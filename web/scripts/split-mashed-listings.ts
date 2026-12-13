/**
 * Scan every listing and split mashed multi-property posts into one listing
 * per parcel (numbered briefs, keycap lists, street inventories, etc.).
 *
 * The original URL is kept on the parcel that best matches the stored listing
 * (price / size / slug). Extra parcels are created with suffixed `wa-fp:` tags.
 * Media stays on the kept listing.
 *
 *   cd web
 *   npx tsx scripts/split-mashed-listings.ts                 # dry-run
 *   npx tsx scripts/split-mashed-listings.ts --apply
 *   npx tsx scripts/split-mashed-listings.ts --slug <slug>
 *   npx tsx scripts/split-mashed-listings.ts --report out.json
 */
import dns from 'node:dns';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import path from 'path';
import { config } from 'dotenv';
import mongoose from 'mongoose';
import { mongoUriForConnect } from './lib/mongo-uri';
import { ALL_CHATS_PATH } from './lib/chat-import-paths';
import {
  splitChatMessages,
  parseMessageMeta,
  cleanBodyForParser,
  listingFingerprint,
} from './lib/chat-import-utils';
import { bestOriginalPostText } from './lib/original-post-text';
import Listing from '../src/models/Listing';
import { listingSchema, resolveListingPropertyTypes } from '../src/lib/validations';
import {
  parseMultipleWhatsAppListings,
  isMultiParcelWhatsAppBrief,
  analyzeListingPostSignals,
  prepareWhatsAppListingDescription,
  type ParsedListing,
} from '../src/lib/whatsapp-listing-parser';
import { prepareListingFieldsForSeo } from '../src/lib/listing-seo-prep';
import { ensureUniqueListingSlug, withSlugHistoryUpdate } from '../src/lib/listing-slug';
import { mergeUniqueLists } from '../src/lib/listing-amenities';

if (process.platform === 'win32') {
  dns.setServers(['8.8.8.8', '1.1.1.1']);
}

const MIN_PLAUSIBLE_PRICE = 100_000;
/** Mega-parcel JV land sits in the tens of billions; past this is a parse artefact. */
const MAX_PLAUSIBLE_PRICE = 80_000_000_000;
const FP_TAG_RE = /^wa-fp:([0-9a-f]{8,64})(?:-(\d+))?$/i;

type Loc = { address: string; city: string; state: string; suburb?: string };

type ListingRow = {
  _id: mongoose.Types.ObjectId;
  slug?: string;
  previousSlugs?: string[];
  title?: string;
  description?: string;
  originalDescription?: string;
  price?: number;
  listingType?: string;
  rentPeriod?: string;
  propertyType?: string;
  propertyTypes?: string[];
  area?: number;
  bedrooms?: number;
  bathrooms?: number;
  toilets?: number;
  location?: Loc;
  amenities?: string[];
  tags?: string[];
  status?: string;
  images?: { url: string; public_id: string }[];
  videos?: { url: string; public_id: string }[];
  contactSource?: string;
  agentName?: string;
  agentPhone?: string;
  agentEmail?: string;
  createdBy?: mongoose.Types.ObjectId;
  createdByType?: string;
  createdAt?: Date;
  viewCount?: number;
};

type ParcelPreview = {
  index: number;
  title: string;
  price: number;
  listingType: string;
  propertyType: string;
  area?: number;
  city?: string;
  suburb?: string;
  bedrooms: number;
  keep: boolean;
};

type SplitCandidate = {
  id: string;
  slug?: string;
  title?: string;
  source: string;
  keepIndex: number;
  parcels: ParcelPreview[];
};

function parseArgs() {
  const argv = process.argv.slice(2);
  const at = (flag: string) => {
    const i = argv.indexOf(flag);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  return {
    apply: argv.includes('--apply'),
    slug: at('--slug'),
    report: at('--report'),
    limit: at('--limit') ? Number(at('--limit')) : undefined,
  };
}

function fpFromTags(tags: string[] | undefined): { raw: string; base: string; suffix: number | null } | null {
  const tag = (tags || []).find((t) => t.startsWith('wa-fp:'));
  if (!tag) return null;
  const m = tag.match(FP_TAG_RE);
  if (!m) {
    const rest = tag.slice('wa-fp:'.length);
    const dash = rest.match(/^(.+)-(\d+)$/);
    if (dash) return { raw: rest, base: dash[1], suffix: Number(dash[2]) };
    return { raw: rest, base: rest, suffix: null };
  }
  return {
    raw: m[1] + (m[2] != null ? `-${m[2]}` : ''),
    base: m[1],
    suffix: m[2] != null ? Number(m[2]) : null,
  };
}

function fpTagForIndex(base: string, index: number, keepIndex: number): string {
  return index === keepIndex ? `wa-fp:${base}` : `wa-fp:${base}-${index}`;
}

function buildChatBodyByFingerprint(): Map<string, string> {
  const map = new Map<string, string>();
  if (!existsSync(ALL_CHATS_PATH)) return map;
  const raw = readFileSync(ALL_CHATS_PATH, 'utf8');
  for (const full of splitChatMessages(raw)) {
    const { body, senderPhone } = parseMessageMeta(full);
    const clean = cleanBodyForParser(body);
    if (clean.length < 15) continue;
    const withPhone = listingFingerprint(clean, senderPhone);
    const noPhone = listingFingerprint(clean, undefined);
    if (!map.has(withPhone)) map.set(withPhone, clean);
    if (!map.has(noPhone)) map.set(noPhone, clean);
  }
  return map;
}

function chatBodyForFp(fp: string, map: Map<string, string>): string | undefined {
  const exact = map.get(fp);
  if (exact) return exact;
  const base = fp.replace(/-\d+$/, '');
  return map.get(base);
}

const SINGLE_ASSET_PITCH_RE =
  /land only is worth|sell immediately for|complete it with|what a good investment|buy for.{0,80}sell/i;

/** True when the post looks like several distinct properties, not one deal with extra figures. */
function isSplitCandidateText(text: string): boolean {
  if (isMultiParcelWhatsAppBrief(text)) return true;
  const sig = analyzeListingPostSignals(text);
  if (sig.rentIntentCount + sig.saleIntentCount >= 3) return true;
  const pricedParas = text
    .split(/\n\s*\n+/)
    .filter(
      (p) =>
        /₦|#\s*[\d,.]+|\b[\d.,]+\s*(?:m|k|bn|million|billion)\b/i.test(p) && p.length >= 40
    );
  return pricedParas.length >= 2;
}

function isGenericCity(city: string | undefined): boolean {
  const c = (city || '').trim().toLowerCase();
  return !c || c === 'lagos' || c === 'abuja' || c === 'fct' || c === 'nigeria';
}

/** A parcel we are willing to persist as its own listing. */
function isStrongParcel(p: ParsedListing): boolean {
  if (p.price < MIN_PLAUSIBLE_PRICE || p.price > MAX_PLAUSIBLE_PRICE) return false;
  const hasPlace = Boolean(p.location?.suburb) || !isGenericCity(p.location?.city);
  return p.bedrooms > 0 || (p.area ?? 0) > 0 || hasPlace;
}

function parcelSignature(p: ParsedListing): string {
  const city = (p.location?.city || '').trim().toLowerCase();
  const suburb = (p.location?.suburb || '').trim().toLowerCase();
  return [p.price, p.area || 0, city, suburb, p.listingType, p.bedrooms || 0].join('|');
}

function scoreParcel(parsed: ParsedListing, row: ListingRow): number {
  let s = 0;
  const storedPrice = Number(row.price) || 0;
  if (parsed.price > 0 && storedPrice > 0) {
    const rel = Math.abs(parsed.price - storedPrice) / Math.max(parsed.price, storedPrice);
    s += (1 - Math.min(rel, 1)) * 10;
  }
  const storedArea = Number(row.area) || 0;
  if (parsed.area && storedArea) {
    const rel = Math.abs(parsed.area - storedArea) / Math.max(parsed.area, storedArea);
    s += (1 - Math.min(rel, 1)) * 8;
  }
  const storedCity = (row.location?.city || '').trim().toLowerCase();
  const parsedCity = (parsed.location?.city || '').trim().toLowerCase();
  if (storedCity && parsedCity && storedCity === parsedCity) s += 3;
  if (parsed.bedrooms && row.bedrooms && parsed.bedrooms === row.bedrooms) s += 2;
  const slug = (row.slug || '').toLowerCase();
  if (slug && parsed.area) {
    const areaToken = String(Math.round(parsed.area));
    if (slug.includes(`${areaToken}-sqm`) || slug.includes(`-${areaToken}-`)) s += 6;
  }
  return s;
}

function ensureLocation(parsed: ParsedListing, source: ListingRow): Loc {
  const loc = parsed.location || { address: '', city: '', state: '' };
  let address = (loc.address || '').trim();
  if (address.length < 5) {
    address = [loc.suburb, loc.city, loc.state].filter(Boolean).join(', ');
  }
  if (address.length < 5) {
    address = (source.location?.address || '').trim() || address;
  }
  const city = (loc.city || '').trim() || (source.location?.city || '').trim();
  const state = (loc.state || '').trim() || (source.location?.state || '').trim();
  const suburb = (loc.suburb || '').trim() || undefined;
  return suburb ? { address, city, state, suburb } : { address, city, state };
}

function buildPayload(parsed: ParsedListing, source: ListingRow, tags: string[]) {
  const resolved = resolveListingPropertyTypes({
    propertyType: parsed.propertyType,
    propertyTypes: [parsed.propertyType],
    bedrooms: parsed.bedrooms,
  });
  const location = ensureLocation(parsed, source);
  const listingType = parsed.listingType;
  const rentPeriod =
    listingType === 'rent' ? parsed.rentPeriod || source.rentPeriod || 'year' : undefined;
  const description = prepareWhatsAppListingDescription(parsed.description || '');
  return {
    title: (parsed.title || source.title || 'Property listing').slice(0, 200),
    description: description.length >= 20 ? description : `${description}\n\n(Imported from WhatsApp chat.)`.slice(0, 5000),
    listingType,
    propertyType: resolved?.propertyType || parsed.propertyType,
    propertyTypes: resolved?.propertyTypes || [parsed.propertyType],
    price: parsed.price,
    location,
    bedrooms: parsed.bedrooms || 0,
    bathrooms: parsed.bathrooms || 0,
    toilets: parsed.toilets ?? 0,
    area: parsed.area,
    amenities: parsed.amenities?.length ? parsed.amenities : [],
    tags,
    contactSource: (source.contactSource as 'author' | 'listing') || 'author',
    agentName: parsed.agentName || source.agentName,
    agentPhone: parsed.agentPhone || source.agentPhone,
    agentEmail: parsed.agentEmail || source.agentEmail,
    rentPeriod,
    status: (source.status === 'draft' ? 'draft' : 'active') as 'draft' | 'active',
    images: [] as { url: string; public_id: string }[],
    videos: [] as { url: string; public_id: string }[],
  };
}

async function main() {
  const { apply, slug, report, limit } = parseArgs();
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (existsSync(envPath)) config({ path: envPath });
  if (!process.env.MONGODB_URI) {
    console.error('MONGODB_URI missing');
    process.exit(1);
  }

  const chatBodies = buildChatBodyByFingerprint();
  console.log(`Loaded ${chatBodies.size} chat fingerprints from All_chats.txt`);

  await mongoose.connect(mongoUriForConnect(process.env.MONGODB_URI));

  const filter: Record<string, unknown> = {};
  if (slug) filter.$or = [{ slug }, { previousSlugs: slug }];

  const rows = (await Listing.find(filter)
    .select(
      '_id slug previousSlugs title description originalDescription price listingType rentPeriod propertyType propertyTypes area bedrooms bathrooms toilets location amenities tags status images videos contactSource agentName agentPhone agentEmail createdBy createdByType createdAt viewCount'
    )
    .lean()
    .exec()) as ListingRow[];

  console.log(`Scanning ${rows.length} listing(s)…`);

  const existingFpTags = new Set<string>();
  for (const row of rows) {
    for (const t of row.tags || []) {
      if (t.startsWith('wa-fp:')) existingFpTags.add(t);
    }
  }

  const alreadySplitBases = new Set<string>();
  for (const tag of existingFpTags) {
    const parsed = fpFromTags([tag]);
    if (parsed?.suffix != null) alreadySplitBases.add(parsed.base.toLowerCase());
  }

  const candidates: SplitCandidate[] = [];
  const skipped: Record<string, number> = {
    noSource: 0,
    notBulletin: 0,
    alreadySplit: 0,
    childListing: 0,
    parseLt2: 0,
    notDistinct: 0,
    validationFailed: 0,
  };

  for (const row of rows) {
    const fpInfo = fpFromTags(row.tags);
    if (fpInfo?.suffix != null) {
      skipped.childListing++;
      continue;
    }

    const chatText =
      fpInfo && chatBodyForFp(fpInfo.base, chatBodies)
        ? chatBodyForFp(fpInfo.base, chatBodies)
        : undefined;
    const { text, source } = chatText
      ? { text: chatText, source: 'chat' as const }
      : bestOriginalPostText(row, chatBodies);
    if (!text || text.length < 40) {
      skipped.noSource++;
      continue;
    }

    if (fpInfo && alreadySplitBases.has(fpInfo.base.toLowerCase())) {
      skipped.alreadySplit++;
      continue;
    }

    if (SINGLE_ASSET_PITCH_RE.test(text) && !isMultiParcelWhatsAppBrief(text)) {
      skipped.notBulletin++;
      continue;
    }

    if (!isSplitCandidateText(text)) {
      skipped.notBulletin++;
      continue;
    }

    const multi = parseMultipleWhatsAppListings(text).filter((r) => isStrongParcel(r.parsed));
    if (multi.length < 2) {
      skipped.parseLt2++;
      continue;
    }

    const signatures = new Set(multi.map((r) => parcelSignature(r.parsed)));
    if (signatures.size < 2) {
      skipped.notDistinct++;
      continue;
    }

    // One house quoted with its plot (or the same suburb restated as "Lagos")
    // produces two parses at the same asking price — that is still one listing.
    if (multi.length === 2 && multi[0].parsed.price === multi[1].parsed.price) {
      skipped.notDistinct++;
      continue;
    }

    const baseFp = fpInfo?.base || listingFingerprint(text, row.agentPhone);
    let keepIndex = 0;
    let bestScore = -1;
    for (let i = 0; i < multi.length; i++) {
      const score = scoreParcel(multi[i].parsed, row);
      if (score > bestScore) {
        bestScore = score;
        keepIndex = i;
      }
    }

    const built: Array<{
      index: number;
      payload: Record<string, unknown>;
      originalDescription: string;
      seoDescription: string;
      seoOriginal?: string;
      tags: string[];
    }> = [];
    let invalid = false;
    for (let i = 0; i < multi.length; i++) {
      const parsed = multi[i].parsed;
      if (!parsed.agentPhone && row.agentPhone) parsed.agentPhone = row.agentPhone;
      if (!parsed.agentName && row.agentName) parsed.agentName = row.agentName;

      const baseTags = (row.tags || []).filter(
        (t) => !t.startsWith('wa-fp:') && t !== 'wa-rewritten'
      );
      const tags = mergeUniqueLists(baseTags, [fpTagForIndex(baseFp, i, keepIndex)]);
      const payload = buildPayload(parsed, row, tags);
      const validated = listingSchema.safeParse(payload);
      if (!validated.success) {
        invalid = true;
        break;
      }

      const originalDescription = prepareWhatsAppListingDescription(parsed.description);
      let seoDescription = originalDescription;
      let seoOriginal: string | undefined = originalDescription;
      let seoTags = tags;
      if (apply) {
        const seo = prepareListingFieldsForSeo({
          title: payload.title,
          description: originalDescription,
          price: payload.price,
          listingType: payload.listingType,
          rentPeriod: payload.rentPeriod,
          propertyType: payload.propertyType,
          propertyTypes: payload.propertyTypes,
          location: payload.location,
          tags: payload.tags,
          amenities: payload.amenities,
          bedrooms: payload.bedrooms,
          bathrooms: payload.bathrooms,
          toilets: payload.toilets,
          area: payload.area,
          images: i === keepIndex ? row.images : [],
          videos: i === keepIndex ? row.videos : [],
        });
        seoDescription = seo.description;
        seoOriginal = seo.originalDescription;
        seoTags = seo.tags;
      }

      built.push({
        index: i,
        payload: validated.data as unknown as Record<string, unknown>,
        originalDescription,
        seoDescription,
        seoOriginal,
        tags: seoTags,
      });
    }

    if (invalid || built.length < 2) {
      skipped.validationFailed++;
      continue;
    }

    const extraTags = built
      .filter((b) => b.index !== keepIndex)
      .map((b) => fpTagForIndex(baseFp, b.index, keepIndex));
    const alreadyExist = extraTags.filter((t) => existingFpTags.has(t));
    if (alreadyExist.length === extraTags.length && extraTags.length > 0) {
      skipped.alreadySplit++;
      continue;
    }

    candidates.push({
      id: String(row._id),
      slug: row.slug,
      title: row.title,
      source,
      keepIndex,
      parcels: built.map((b) => {
        const p = b.payload as {
          title: string;
          price: number;
          listingType: string;
          propertyType: string;
          area?: number;
          bedrooms: number;
          location?: Loc;
        };
        return {
          index: b.index,
          title: p.title,
          price: p.price,
          listingType: p.listingType,
          propertyType: p.propertyType,
          area: p.area,
          city: p.location?.city,
          suburb: p.location?.suburb,
          bedrooms: p.bedrooms,
          keep: b.index === keepIndex,
        };
      }),
    });

    (row as ListingRow & { __built?: typeof built; __baseFp?: string }).__built = built;
    (row as ListingRow & { __keepIndex?: number }).__keepIndex = keepIndex;
  }

  const toProcess = typeof limit === 'number' && Number.isFinite(limit)
    ? candidates.slice(0, Math.max(0, limit))
    : candidates;

  console.log(
    `\nCandidates: ${candidates.length} mashed listing(s) → ${candidates.reduce((n, c) => n + c.parcels.length, 0)} parcels` +
      (toProcess.length !== candidates.length ? ` (processing ${toProcess.length})` : '')
  );
  console.log(
    `Skipped: ${Object.entries(skipped)
      .map(([k, v]) => `${k}=${v}`)
      .join(' | ')}`
  );

  for (const c of toProcess) {
    console.log(
      `\n${apply ? '' : '[dry-run] '}${c.slug || c.id}  (${c.parcels.length} posts, keep #${c.keepIndex + 1}, via ${c.source})`
    );
    const shown = c.parcels.slice(0, 8);
    for (const p of shown) {
      const loc = [p.suburb, p.city].filter(Boolean).join(', ') || '—';
      console.log(
        `  ${p.keep ? '*' : ' '}#${p.index + 1} ${p.title} | ₦${p.price.toLocaleString('en-NG')} | ${p.listingType} | ${p.propertyType}` +
          `${p.area ? ` | ${p.area} sqm` : ''} | ${p.bedrooms || 0} bed | ${loc}`
      );
    }
    if (c.parcels.length > shown.length) {
      console.log(`  … +${c.parcels.length - shown.length} more`);
    }
  }

  if (report) {
    writeFileSync(
      path.resolve(process.cwd(), report),
      JSON.stringify({ scanned: rows.length, skipped, candidates: toProcess }, null, 2),
      'utf8'
    );
    console.log(`\nWrote report ${report}`);
  }

  if (!apply) {
    console.log('\nDry run only. Re-run with --apply to write.');
    await mongoose.disconnect();
    return;
  }

  const idSet = new Set(toProcess.map((c) => c.id));
  let updated = 0;
  let created = 0;

  for (const row of rows) {
    if (!idSet.has(String(row._id))) continue;
    const built = (row as ListingRow & { __built?: typeof candidates[number] extends never ? never : Array<{
      index: number;
      payload: Record<string, unknown>;
      originalDescription: string;
      seoDescription: string;
      seoOriginal?: string;
      tags: string[];
    }> }).__built;
    const keepIndex = (row as ListingRow & { __keepIndex?: number }).__keepIndex;
    if (!built || keepIndex == null) continue;

    const keep = built[keepIndex];
    const previousSlug = typeof row.slug === 'string' ? row.slug.trim() : '';
    const newSlug = await ensureUniqueListingSlug({
      title: String(keep.payload.title),
      location: keep.payload.location as { city?: string; state?: string },
      excludeId: String(row._id),
    });

    const updateOp: Record<string, unknown> = {
      $set: {
        ...keep.payload,
        description: keep.seoDescription,
        originalDescription: keep.seoOriginal || keep.originalDescription,
        tags: keep.tags,
        images: row.images || [],
        videos: row.videos || [],
        status: row.status && row.status !== 'draft' ? row.status : keep.payload.status,
      },
    };
    withSlugHistoryUpdate(updateOp, previousSlug, newSlug);
    await Listing.updateOne({ _id: row._id }, updateOp);
    updated++;
    console.log(`Updated original → /listings/${newSlug}`);

    for (const item of built) {
      if (item.index === keepIndex) continue;
      const extraTag = (item.tags || []).find((t) => t.startsWith('wa-fp:'));
      if (extraTag) {
        const exists = await Listing.findOne({ tags: extraTag }).select('_id slug').lean();
        if (exists) {
          console.log(`  skip existing ${extraTag} → /listings/${(exists as { slug?: string }).slug}`);
          continue;
        }
      }
      const slugNew = await ensureUniqueListingSlug({
        title: String(item.payload.title),
        location: item.payload.location as { city?: string; state?: string },
      });
      await Listing.create({
        ...item.payload,
        description: item.seoDescription,
        originalDescription: item.seoOriginal || item.originalDescription,
        tags: item.tags,
        slug: slugNew,
        images: [],
        videos: [],
        createdBy: row.createdBy,
        createdByType: row.createdByType || 'user',
        viewCount: 0,
        createdAt: row.createdAt,
        updatedAt: new Date(),
      });
      created++;
      console.log(`  created /listings/${slugNew}`);
    }
  }

  console.log(`\nDone. Updated ${updated}, created ${created}.`);
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
