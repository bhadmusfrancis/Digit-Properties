/**
 * Split the mashed 12-deal JV bulletin into one listing per parcel.
 *
 * Source: https://www.digitproperties.com/listings/900-sqm-2-bed-apartment-at-lekki-epe-expressway-lekki-lagos-lekki
 *
 * The existing URL is kept as a previousSlug on the 900 sqm Osapa London deal.
 *
 *   cd web
 *   npx tsx scripts/split-lekki-jv-bulletin.ts           # dry-run
 *   npx tsx scripts/split-lekki-jv-bulletin.ts --apply
 */
import dns from 'node:dns';
import { existsSync, readFileSync } from 'fs';
import path from 'path';
import { config } from 'dotenv';
import mongoose from 'mongoose';
import { mongoUriForConnect } from './lib/mongo-uri';
import {
  ALL_CHATS_PATH,
} from './lib/chat-import-paths';
import {
  splitChatMessages,
  parseMessageMeta,
  cleanBodyForParser,
} from './lib/chat-import-utils';
import Listing from '../src/models/Listing';
import { listingSchema } from '../src/lib/validations';
import { LISTING_TYPE } from '../src/lib/constants';
import {
  parseWhatsAppListingText,
  prepareWhatsAppListingDescription,
  splitByKeycapNumbers,
} from '../src/lib/whatsapp-listing-parser';
import { buildCanonicalListingTitle } from '../src/lib/listing-title';
import { ensureUniqueListingSlug, withSlugHistoryUpdate } from '../src/lib/listing-slug';
import { prepareListingFieldsForSeo } from '../src/lib/listing-seo-prep';
import { mergeUniqueLists } from '../src/lib/listing-amenities';

if (process.platform === 'win32') {
  dns.setServers(['8.8.8.8', '1.1.1.1']);
}

const SLUG = '900-sqm-2-bed-apartment-at-lekki-epe-expressway-lekki-lagos-lekki';
const BASE_FP = 'd15b2f42f45489be2fcb77baa47d8f8e37edae5a';
/** Existing document becomes this parcel (900 sqm Osapa London). */
const KEEP_INDEX = 6;

type Loc = { address: string; city: string; state: string; suburb?: string };

type Spec = {
  location: Loc;
  area?: number;
  price: number;
  listingType: 'joint_venture' | 'sale';
  propertyType: 'land' | 'commercial';
  titleOverride?: string;
};

const SPECS: Spec[] = [
  {
    location: { address: 'Victoria Island, Lagos', city: 'Victoria Island', state: 'Lagos' },
    area: 1200,
    price: 3_000_000_000,
    listingType: 'joint_venture',
    propertyType: 'land',
  },
  {
    location: { address: 'Osborne 2, Ikoyi, Lagos', city: 'Ikoyi', state: 'Lagos', suburb: 'Osborne 2' },
    area: 730,
    price: 1_825_000_000,
    listingType: 'joint_venture',
    propertyType: 'land',
  },
  {
    location: {
      address: 'Okun-Ajah Road, off Ogombo Road, Ajah, Lagos',
      city: 'Ajah',
      state: 'Lagos',
    },
    price: 3_000_000_000,
    listingType: 'joint_venture',
    propertyType: 'land',
    titleOverride: '20 Plot Land at Okun-Ajah Road, Ajah, Lagos',
  },
  {
    location: {
      address: 'Sea Gate Estate, Spar Road, Ikate, Lekki, Lagos',
      city: 'Lekki',
      state: 'Lagos',
      suburb: 'Sea Gate Estate',
    },
    area: 1500,
    price: 1_350_000_000,
    listingType: 'joint_venture',
    propertyType: 'land',
  },
  {
    location: {
      address: 'Lekki-Epe Expressway, Igbo-Efon, Lekki, Lagos',
      city: 'Lekki',
      state: 'Lagos',
      suburb: 'Igbo-Efon',
    },
    area: 1280,
    price: 1_200_000_000,
    listingType: 'joint_venture',
    propertyType: 'commercial',
  },
  {
    location: {
      address: 'Ilasan, Ikate, Lekki, Lagos',
      city: 'Lekki',
      state: 'Lagos',
      suburb: 'Ilasan',
    },
    area: 654,
    price: 650_000_000,
    listingType: 'joint_venture',
    propertyType: 'land',
  },
  {
    location: {
      address: 'Osapa London, Lekki, Lagos',
      city: 'Lekki',
      state: 'Lagos',
      suburb: 'Osapa London',
    },
    area: 900,
    price: 870_000_000,
    listingType: 'joint_venture',
    propertyType: 'land',
  },
  {
    location: {
      address: 'Ilasan, Ikate, Lekki, Lagos',
      city: 'Lekki',
      state: 'Lagos',
      suburb: 'Ilasan',
    },
    area: 721.778,
    price: 750_000_000,
    listingType: 'joint_venture',
    propertyType: 'land',
  },
  {
    location: {
      address: 'Off Platinum Way, by Nicon Town Estate, Jakande, Lekki, Lagos',
      city: 'Lekki',
      state: 'Lagos',
      suburb: 'Jakande',
    },
    area: 931,
    price: 1_000_000_000,
    listingType: 'joint_venture',
    propertyType: 'land',
  },
  {
    location: {
      address: 'Off Admiralty Way, Lekki Phase 1, Lagos',
      city: 'Lekki',
      state: 'Lagos',
      suburb: 'Lekki Phase 1',
    },
    area: 12_000,
    price: 30_000_000_000,
    listingType: 'joint_venture',
    propertyType: 'land',
  },
  {
    location: {
      address: 'Ologolo, Lekki, Lagos',
      city: 'Lekki',
      state: 'Lagos',
      suburb: 'Ologolo',
    },
    area: 638,
    price: 400_000_000,
    listingType: 'joint_venture',
    propertyType: 'land',
  },
  {
    location: {
      address: 'Akin Ogunlewe Street, Victoria Island, Lagos',
      city: 'Victoria Island',
      state: 'Lagos',
    },
    area: 3000,
    price: 8_400_000_000,
    listingType: 'joint_venture',
    propertyType: 'land',
  },
];

function fpTagForIndex(index: number): string {
  return index === KEEP_INDEX ? `wa-fp:${BASE_FP}` : `wa-fp:${BASE_FP}-${index}`;
}

function findSourceMessage(): string {
  if (!existsSync(ALL_CHATS_PATH)) {
    throw new Error(`All_chats.txt not found at ${ALL_CHATS_PATH}`);
  }
  const raw = readFileSync(ALL_CHATS_PATH, 'utf8');
  const messages = splitChatMessages(raw);
  for (const full of messages) {
    const { body } = parseMessageMeta(full);
    const clean = cleanBodyForParser(body);
    if (
      clean.includes('Available JV Without Premium') &&
      clean.includes('OSAPA LONDON') &&
      clean.includes('Akin Ogunlewe')
    ) {
      return clean;
    }
  }
  throw new Error('Source chat message not found in All_chats.txt');
}

async function main() {
  const apply = process.argv.includes('--apply');
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (existsSync(envPath)) config({ path: envPath });
  if (!process.env.MONGODB_URI) {
    console.error('MONGODB_URI missing');
    process.exit(1);
  }

  await mongoose.connect(mongoUriForConnect(process.env.MONGODB_URI));

  const source = await Listing.findOne({
    $or: [{ slug: SLUG }, { previousSlugs: SLUG }, { tags: `wa-fp:${BASE_FP}` }],
  });
  if (!source) {
    console.error('Source listing not found');
    await mongoose.disconnect();
    process.exit(1);
  }

  const already = await Listing.find({
    tags: { $regex: `^wa-fp:${BASE_FP}-\\d+$` },
  })
    .select('slug title tags')
    .lean();
  if (already.length > 0) {
    console.error(
      `Already split (${already.length} extra listings with suffixed wa-fp). Aborting.`
    );
    for (const row of already) {
      console.error(`  ${row.slug}  ${(row as { title?: string }).title}`);
    }
    await mongoose.disconnect();
    process.exit(1);
  }

  const clean = findSourceMessage();
  const blocks = splitByKeycapNumbers(clean);
  if (blocks.length !== SPECS.length) {
    console.error(`Expected ${SPECS.length} blocks, got ${blocks.length}`);
    await mongoose.disconnect();
    process.exit(1);
  }

  type Built = {
    index: number;
    payload: Record<string, unknown>;
    originalDescription: string;
    seoDescription: string;
    seoOriginal?: string;
    tags: string[];
  };
  const built: Built[] = [];

  for (let i = 0; i < blocks.length; i++) {
    const spec = SPECS[i];
    const parsed = parseWhatsAppListingText(blocks[i]).parsed;
    const originalDescription = prepareWhatsAppListingDescription(blocks[i]);
    const location = {
      address: spec.location.address,
      city: spec.location.city,
      state: spec.location.state,
      ...(spec.location.suburb ? { suburb: spec.location.suburb } : {}),
    };
    const title =
      spec.titleOverride ??
      buildCanonicalListingTitle({
        listingType: spec.listingType,
        propertyType: spec.propertyType,
        propertyTypes: [spec.propertyType],
        address: location.address,
        city: location.city,
        state: location.state,
        suburb: location.suburb,
        bedrooms: 0,
        area: spec.area,
        description: originalDescription,
      }).slice(0, 200);

    const baseTags = (source.tags || []).filter(
      (t) => !t.startsWith('wa-fp:') && t !== 'wa-rewritten'
    );
    const tags = mergeUniqueLists(baseTags, [fpTagForIndex(i)]);

    const seo = prepareListingFieldsForSeo({
      title,
      description: originalDescription,
      price: spec.price,
      listingType: spec.listingType,
      propertyType: spec.propertyType,
      propertyTypes: [spec.propertyType],
      location,
      tags,
      amenities: [],
      bedrooms: 0,
      bathrooms: 0,
      toilets: 0,
      area: spec.area,
    });

    const payload = {
      title,
      description: seo.description,
      listingType: spec.listingType,
      propertyType: spec.propertyType,
      propertyTypes: [spec.propertyType],
      price: spec.price,
      location,
      bedrooms: 0,
      bathrooms: 0,
      toilets: 0,
      area: spec.area,
      amenities: [],
      tags: seo.tags,
      contactSource: source.contactSource || 'author',
      agentName: source.agentName || parsed.agentName,
      agentPhone: source.agentPhone || parsed.agentPhone,
      agentEmail: source.agentEmail || parsed.agentEmail,
      status: 'active' as const,
      images: [],
      videos: [],
    };

    const validated = listingSchema.safeParse(payload);
    if (!validated.success) {
      console.error(`#${i + 1} failed validation`, validated.error.flatten());
      await mongoose.disconnect();
      process.exit(1);
    }

    built.push({
      index: i,
      payload: validated.data as unknown as Record<string, unknown>,
      originalDescription,
      seoDescription: seo.description,
      seoOriginal: seo.originalDescription,
      tags: seo.tags,
    });

    console.log(
      `${apply ? '' : '[dry-run] '}#${i + 1}${i === KEEP_INDEX ? ' (keep URL)' : ''}: ${title} | ₦${spec.price.toLocaleString('en-NG')} | ${spec.listingType} | ${spec.propertyType} | ${spec.area ?? '—'} sqm | ${location.suburb || location.city}`
    );
  }

  if (!apply) {
    console.log('\nDry run only. Re-run with --apply to write.');
    await mongoose.disconnect();
    return;
  }

  const keep = built[KEEP_INDEX];
  const previousSlug = typeof source.slug === 'string' ? source.slug.trim() : '';
  const newSlug = await ensureUniqueListingSlug({
    title: String(keep.payload.title),
    location: keep.payload.location as { city?: string; state?: string },
    excludeId: String(source._id),
  });

  const updateOp: Record<string, unknown> = {
    $set: {
      ...keep.payload,
      description: keep.seoDescription,
      originalDescription: keep.seoOriginal || keep.originalDescription,
      tags: keep.tags,
      listingType: keep.payload.listingType ?? LISTING_TYPE.JOINT_VENTURE,
    },
  };
  withSlugHistoryUpdate(updateOp, previousSlug, newSlug);
  await Listing.updateOne({ _id: source._id }, updateOp);
  console.log(`Updated original → /listings/${newSlug}`);

  const created: string[] = [];
  for (const item of built) {
    if (item.index === KEEP_INDEX) continue;
    const slug = await ensureUniqueListingSlug({
      title: String(item.payload.title),
      location: item.payload.location as { city?: string; state?: string },
    });
    await Listing.create({
      ...item.payload,
      description: item.seoDescription,
      originalDescription: item.seoOriginal || item.originalDescription,
      tags: item.tags,
      slug,
      createdBy: source.createdBy,
      createdByType: source.createdByType,
      viewCount: 0,
      createdAt: source.createdAt,
      updatedAt: new Date(),
    });
    created.push(`/listings/${slug}`);
    console.log(`Created ${created[created.length - 1]}`);
  }

  console.log(`\nDone. Updated 1, created ${created.length}.`);
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
