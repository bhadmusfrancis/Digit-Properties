/**
 * Allocate listing contact (agentName / agentPhone) from WhatsApp chat exports
 * using the same bodySimilarity / best-match score as recover-without-fp.
 *
 * Match order:
 *   1. Exact wa-fp: tag → chat message header contact
 *   2. Fuzzy findBestMatch (bodySimilarity, default min score 85)
 *
 *   cd web
 *   npx tsx scripts/backfill-listing-contacts-from-chats.ts
 *   npx tsx scripts/backfill-listing-contacts-from-chats.ts --apply
 *   npx tsx scripts/backfill-listing-contacts-from-chats.ts --apply --min-score 80
 *   npx tsx scripts/backfill-listing-contacts-from-chats.ts --apply --overwrite
 *   npx tsx scripts/backfill-listing-contacts-from-chats.ts --apply --set-contact-source listing
 */
import dns from 'node:dns';
import { existsSync, readFileSync } from 'fs';
import path from 'path';
import {
  bodySimilarity,
  cleanBodyForParser,
  listingFingerprint,
  parseMessageMeta,
  splitChatMessages,
} from './lib/chat-import-utils';
import {
  ALL_CHATS_PATH,
  REPO_ROOT,
  discoverChatExportDirs,
  resolveChatExportTextPath,
} from './lib/chat-import-paths';
import { mongoUriForConnect } from './lib/mongo-uri';
import { looksLikeHumanizedListingHtml } from '../src/lib/whatsapp-description';
import { stripHtml } from '../src/lib/utils';

if (process.platform === 'win32') {
  dns.setServers(['8.8.8.8', '1.1.1.1']);
}

const STOP_WORDS = new Set([
  'bed',
  'bedroom',
  'bedrooms',
  'at',
  'in',
  'for',
  'sale',
  'rent',
  'sqm',
  'the',
  'and',
  'nigeria',
]);

type ChatMessage = {
  body: string;
  clean: string;
  cleanLower: string;
  fp: string;
  senderName: string;
  senderPhone?: string;
};

type ChatIndex = {
  messages: ChatMessage[];
  byFp: Map<string, ChatMessage>;
  byToken: Map<string, number[]>;
};

function tokenizeForIndex(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

function indexChatText(raw: string, byFp: Map<string, ChatMessage>): number {
  let added = 0;
  for (const full of splitChatMessages(raw)) {
    const { body, senderName, senderPhone } = parseMessageMeta(full);
    const clean = cleanBodyForParser(body);
    if (clean.length < 20) continue;
    // Need a resolvable contact from the header
    if (!senderPhone && !senderName) continue;
    const fp = listingFingerprint(clean, senderPhone);
    const existing = byFp.get(fp);
    if (existing) {
      // Prefer the copy that has a phone
      if (!existing.senderPhone && senderPhone) {
        existing.senderPhone = senderPhone;
        existing.senderName = senderName || existing.senderName;
      }
      continue;
    }
    byFp.set(fp, {
      body,
      clean,
      cleanLower: clean.toLowerCase(),
      fp,
      senderName,
      senderPhone,
    });
    added++;
  }
  return added;
}

function loadChatIndex(): ChatIndex {
  const byFp = new Map<string, ChatMessage>();

  if (existsSync(ALL_CHATS_PATH)) {
    indexChatText(readFileSync(ALL_CHATS_PATH, 'utf8'), byFp);
  }

  for (const exportDir of discoverChatExportDirs(REPO_ROOT)) {
    const textPath = resolveChatExportTextPath(exportDir);
    if (!textPath) continue;
    indexChatText(readFileSync(textPath, 'utf8'), byFp);
  }

  const messages = [...byFp.values()];
  const byToken = new Map<string, number[]>();

  for (let i = 0; i < messages.length; i++) {
    for (const token of new Set(tokenizeForIndex(messages[i]!.clean))) {
      const arr = byToken.get(token);
      if (arr) arr.push(i);
      else byToken.set(token, [i]);
    }
  }

  return { messages, byFp, byToken };
}

function candidateIndices(tokens: string[], byToken: Map<string, number[]>): number[] {
  const counts = new Map<number, number>();
  for (const token of tokens) {
    const hits = byToken.get(token);
    if (!hits) continue;
    for (const idx of hits) {
      counts.set(idx, (counts.get(idx) ?? 0) + 1);
    }
  }
  const minHits = Math.min(2, tokens.length);
  return [...counts.entries()]
    .filter(([, n]) => n >= minHits)
    .map(([idx]) => idx);
}

function parseArgs() {
  const apply = process.argv.includes('--apply');
  const overwrite = process.argv.includes('--overwrite');
  const setContactSourceListing = process.argv.includes('--set-contact-source');
  const minIdx = process.argv.indexOf('--min-score');
  const minScore =
    minIdx >= 0 && process.argv[minIdx + 1]
      ? Math.max(70, parseInt(process.argv[minIdx + 1]!, 10) || 85)
      : 85;
  const limitIdx = process.argv.indexOf('--limit');
  const limit =
    limitIdx >= 0 && process.argv[limitIdx + 1]
      ? Math.max(1, parseInt(process.argv[limitIdx + 1]!, 10) || 0)
      : 0;
  return { apply, overwrite, setContactSourceListing, minScore, limit };
}

function tagValue(tags: string[] | undefined, prefix: string): string | undefined {
  if (!Array.isArray(tags)) return undefined;
  const hit = tags.find((t) => typeof t === 'string' && t.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : undefined;
}

function fpBase(fp: string): string {
  const idx = fp.lastIndexOf('-');
  if (idx <= 0) return fp;
  const suffix = fp.slice(idx + 1);
  if (/^\d+$/.test(suffix)) return fp.slice(0, idx);
  return fp;
}

function locationTokensFromTitle(title: string): string[] {
  const m = title.match(/\s+at\s+(.+)$/i);
  const loc = (m?.[1] ?? title).trim();
  return loc
    .split(/[,/]+/)
    .flatMap((part) => part.trim().split(/\s+/))
    .map((w) => w.toLowerCase().replace(/[^a-z0-9]/g, ''))
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

function bedsFromTitle(title: string): number | undefined {
  const m = title.match(/(\d+)\s*bed/i);
  return m ? Number(m[1]) : undefined;
}

function areaFromTitle(title: string): number | undefined {
  const m = title.match(/(\d[\d,]*)\s*sqm/i);
  if (!m) return undefined;
  const n = Number(m[1].replace(/,/g, ''));
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function listingSearchText(row: {
  title?: string;
  description?: string;
  originalDescription?: string;
  bedrooms?: number;
  area?: number;
}): string {
  const title = String(row.title ?? '').trim();
  const original = stripHtml(String(row.originalDescription ?? '')).trim();
  const desc = stripHtml(String(row.description ?? '')).trim();
  const body =
    original ||
    (desc &&
    !looksLikeHumanizedListingHtml(desc) &&
    !/listed for (?:rent|sale) on digit properties/i.test(desc)
      ? desc
      : '');
  const locMatch = title.match(/\s+at\s+(.+)$/i);
  const loc = locMatch?.[1] ?? '';
  const beds = row.bedrooms || bedsFromTitle(title);
  const area = row.area || areaFromTitle(title);
  const parts = [loc, title.replace(/\s+at\s+.+$/i, '').trim()];
  if (beds) parts.push(`${beds} bed`);
  if (area) parts.push(`${area} sqm`);
  if (body) parts.push(body.slice(0, 500));
  return parts.filter(Boolean).join(' ');
}

function locationHitCount(cleanLower: string, tokens: string[]): number {
  let hits = 0;
  for (const t of tokens) {
    if (cleanLower.includes(t)) hits++;
  }
  return hits;
}

function passesBedFilter(clean: string, beds?: number): boolean {
  if (!beds || beds <= 0) return true;
  return new RegExp(`\\b${beds}\\s*(?:bed(?:room)?s?|br|bd)\\b`, 'i').test(clean);
}

function passesAreaFilter(clean: string, area?: number): boolean {
  if (!area || area <= 0) return true;
  const compact = area.toString();
  const withComma = area.toLocaleString('en-US');
  return clean.includes(compact) || clean.includes(withComma);
}

function findBestMatch(
  row: {
    title?: string;
    description?: string;
    originalDescription?: string;
    bedrooms?: number;
    area?: number;
    agentPhone?: string;
  },
  index: ChatIndex,
  minScore: number
): { message: ChatMessage; score: number; via: 'similarity' } | null {
  const tokens = locationTokensFromTitle(String(row.title ?? ''));
  if (tokens.length < 1) return null;

  const beds = row.bedrooms || bedsFromTitle(String(row.title ?? ''));
  const area = row.area || areaFromTitle(String(row.title ?? ''));
  const query = listingSearchText(row);
  const minLocHits = Math.min(2, tokens.length);
  const candidates = candidateIndices(tokens, index.byToken);

  let best: { message: ChatMessage; score: number } | null = null;
  let secondBest = 0;

  for (const idx of candidates) {
    const msg = index.messages[idx]!;
    if (!msg.senderPhone) continue;
    if (locationHitCount(msg.cleanLower, tokens) < minLocHits) continue;
    if (!passesBedFilter(msg.clean, beds)) continue;
    if (!passesAreaFilter(msg.clean, area)) continue;

    let score = bodySimilarity(query, msg.clean);
    if (row.agentPhone && msg.senderPhone) {
      const a = row.agentPhone.replace(/\D/g, '').slice(-10);
      const b = msg.senderPhone.replace(/\D/g, '').slice(-10);
      if (a && b && a === b) score = Math.min(100, score + 5);
    }

    if (!best || score > best.score) {
      secondBest = best?.score ?? 0;
      best = { message: msg, score };
    } else if (score > secondBest) {
      secondBest = score;
    }
  }

  if (!best || best.score < minScore) return null;
  // Ambiguous: another candidate nearly as good
  if (secondBest >= minScore - 5 && secondBest >= best.score - 3) return null;
  return { message: best.message, score: best.score, via: 'similarity' };
}

function matchByFingerprint(
  tags: string[] | undefined,
  index: ChatIndex
): { message: ChatMessage; score: number; via: 'wa-fp' } | null {
  const fp = tagValue(tags, 'wa-fp:');
  if (!fp) return null;
  const msg = index.byFp.get(fp) || index.byFp.get(fpBase(fp));
  if (!msg || (!msg.senderPhone && !msg.senderName)) return null;
  return { message: msg, score: 100, via: 'wa-fp' };
}

function phonesEqual(a?: string, b?: string): boolean {
  if (!a || !b) return false;
  const da = a.replace(/\D/g, '').slice(-10);
  const db = b.replace(/\D/g, '').slice(-10);
  return !!da && da === db;
}

function needsContact(
  row: { agentPhone?: string; agentName?: string },
  overwrite: boolean
): boolean {
  if (overwrite) return true;
  const phone = String(row.agentPhone ?? '').trim();
  if (!phone || phone === 'unknown') return true;
  // Phone present is enough; name-only gaps are optional fills when we match
  return false;
}

async function main() {
  const { apply, overwrite, setContactSourceListing, minScore, limit } = parseArgs();

  const { config } = await import('dotenv');
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (existsSync(envPath)) config({ path: envPath });

  if (!process.env.MONGODB_URI) {
    console.error('MONGODB_URI missing');
    process.exit(1);
  }

  console.log('Indexing chat exports (with sender contacts)…');
  const index = loadChatIndex();
  const withPhone = index.messages.filter((m) => m.senderPhone).length;
  console.log(
    `Indexed ${index.messages.length} unique messages (${withPhone} with phone)\n`
  );

  const mongoose = (await import('mongoose')).default;
  const Listing = (await import('../src/models/Listing')).default;
  await mongoose.connect(mongoUriForConnect(process.env.MONGODB_URI));

  const rows = (await Listing.find({ tags: 'whatsapp-chat-import' })
    .select(
      '_id title description originalDescription tags agentPhone agentName bedrooms area contactSource'
    )
    .lean()) as {
    _id: { toString(): string };
    title?: string;
    description?: string;
    originalDescription?: string;
    tags?: string[];
    agentPhone?: string;
    agentName?: string;
    bedrooms?: number;
    area?: number;
    contactSource?: string;
  }[];

  const targets = rows.filter((r) => needsContact(r, overwrite));
  const work = limit > 0 ? targets.slice(0, limit) : targets;

  let matchedFp = 0;
  let matchedSim = 0;
  let updated = 0;
  let unchanged = 0;
  let noMatch = 0;
  let noContactOnMatch = 0;

  for (const row of work) {
    const hit =
      matchByFingerprint(row.tags, index) || findBestMatch(row, index, minScore);
    if (!hit) {
      noMatch++;
      continue;
    }
    if (!hit.message.senderPhone && !hit.message.senderName) {
      noContactOnMatch++;
      continue;
    }

    // Match without a phone cannot allocate listing contact phone
    if (!hit.message.senderPhone) {
      noContactOnMatch++;
      continue;
    }

    if (hit.via === 'wa-fp') matchedFp++;
    else matchedSim++;

    const nextName = (hit.message.senderName || row.agentName || '').trim();
    const nextPhone = hit.message.senderPhone.trim();

    const phoneSame = phonesEqual(row.agentPhone, nextPhone);
    const nameSame =
      String(row.agentName ?? '').trim().toLowerCase() === nextName.toLowerCase();
    const sourceSame =
      !setContactSourceListing || row.contactSource === 'listing';

    if (phoneSame && (nameSame || !nextName) && sourceSame) {
      unchanged++;
      continue;
    }

    updated++;
    const preview = (row.title ?? row._id.toString()).slice(0, 55);
    console.log(
      `${apply ? 'update' : 'would update'}: ${preview} (score ${hit.score}, via ${hit.via})`
    );
    console.log(
      `  contact: ${nextName || '—'} | ${nextPhone}  ← was ${row.agentName || '—'} | ${row.agentPhone || '—'}`
    );
    console.log(`  ${hit.message.clean.slice(0, 90).replace(/\s+/g, ' ')}…`);

    if (apply) {
      const $set: Record<string, string> = {
        agentPhone: nextPhone.slice(0, 40),
      };
      if (nextName) $set.agentName = nextName.slice(0, 120);
      if (setContactSourceListing) $set.contactSource = 'listing';
      await Listing.findByIdAndUpdate(row._id, { $set });
    }
  }

  console.log(
    `\nTargets: ${work.length}${limit ? ` (limit ${limit} of ${targets.length})` : ''} | ` +
      `wa-fp matches: ${matchedFp} | similarity matches: ${matchedSim} | ` +
      `${apply ? 'updated' : 'would update'}: ${updated} | unchanged: ${unchanged} | ` +
      `no match: ${noMatch} | match w/o contact: ${noContactOnMatch} | min score: ${minScore}` +
      (overwrite ? ' | overwrite' : ' | missing-phone only') +
      (setContactSourceListing ? ' | set contactSource=listing' : '')
  );

  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
