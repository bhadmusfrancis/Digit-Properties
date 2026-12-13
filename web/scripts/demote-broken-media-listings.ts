/**
 * Demote listings with dead media links to "no media" for ranking.
 *
 * Ranking (_hasMedia in listing-proximity-sort.ts) counts any images[]/videos[]
 * entry with a non-empty url — including Cloudinary URLs that now 404 (dead
 * files left over from the account migration/archive). Those broken entries
 * keep dead listings pinned to the top of results AND show broken thumbnails.
 *
 * This script HEAD-checks every media url. Entries confirmed gone (404/410,
 * plus 401/403 on media CDNs) are stripped from images[]/videos[] so the
 * listing is treated as a no-media listing everywhere (_hasMedia flips to 0
 * automatically — no schema change needed).
 *
 * Only definitive "gone" responses are removed by default; timeouts and 5xx
 * after a retry are reported as "uncertain" and left alone (a flaky network
 * must not delete good media).
 *
 *   cd web
 *   npx tsx scripts/demote-broken-media-listings.ts                 # dry run
 *   npx tsx scripts/demote-broken-media-listings.ts --apply         # strip dead entries
 *   npx tsx scripts/demote-broken-media-listings.ts --apply --cloudinary-only
 *   npx tsx scripts/demote-broken-media-listings.ts --apply --include-uncertain
 *   npx tsx scripts/demote-broken-media-listings.ts --limit 50 --status active
 *
 * Report: scripts/broken-media-report.json
 */
import { existsSync, writeFileSync } from 'fs';
import path from 'path';

import mongoose from 'mongoose';

import { mongoUriForConnect, hasUsableMongoUri } from './lib/mongo-uri';
import Listing from '../src/models/Listing';

const REPORT_PATH = path.resolve(process.cwd(), 'scripts', 'broken-media-report.json');
const DEAD_STATUSES = new Set([401, 403, 404, 410]);
const HEAD_TIMEOUT_MS = 12_000;
const CONCURRENCY = 8;
const MAX_RETRIES = 2;

function parseArgs() {
  const argv = process.argv.slice(2);
  const num = (flag: string) => {
    const i = argv.indexOf(flag);
    return i >= 0 ? Number(argv[i + 1]) || 0 : 0;
  };
  return {
    apply: argv.includes('--apply'),
    cloudinaryOnly: argv.includes('--cloudinary-only'),
    includeUncertain: argv.includes('--include-uncertain'),
    limit: num('--limit'),
    status: argv.includes('--status') ? argv[argv.indexOf('--status') + 1] : '',
  };
}

type MediaEntry = { public_id?: string; url?: string; thumbnail?: string };
type Verdict = 'ok' | 'dead' | 'uncertain';

async function checkUrlOnce(url: string): Promise<{ status: number | null; err?: string }> {
  try {
    const res = await fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
      signal: AbortSignal.timeout(HEAD_TIMEOUT_MS),
    });
    // Some CDNs reject HEAD — retry with a 1-byte GET instead of trusting it.
    if (res.status === 405 || res.status === 501) {
      const get = await fetch(url, {
        method: 'GET',
        headers: { Range: 'bytes=0-0' },
        redirect: 'follow',
        signal: AbortSignal.timeout(HEAD_TIMEOUT_MS),
      });
      await get.arrayBuffer().catch(() => undefined);
      return { status: get.status };
    }
    return { status: res.status };
  } catch (e: any) {
    return { status: null, err: e?.message || String(e) };
  }
}

async function checkUrl(url: string): Promise<{ verdict: Verdict; status: number | null; err?: string }> {
  let last: { status: number | null; err?: string } = { status: null };
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    last = await checkUrlOnce(url);
    if (last.status === null) continue; // network error/timeout → retry
    if (DEAD_STATUSES.has(last.status)) return { verdict: 'dead', ...last };
    if (last.status >= 200 && last.status < 400) return { verdict: 'ok', ...last };
    // 4xx not in DEAD (e.g. 400) and 5xx are treated as uncertain; retry once more.
  }
  return { verdict: last.status !== null && last.status < 500 ? 'dead' : 'uncertain', ...last };
}

async function main() {
  const { apply, cloudinaryOnly, includeUncertain, limit, status } = parseArgs();

  const { config } = await import('dotenv');
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (existsSync(envPath)) config({ path: envPath });

  if (!hasUsableMongoUri(process.env.MONGODB_URI || '')) {
    console.error('MONGODB_URI missing (web/.env.local)');
    process.exit(1);
  }
  await mongoose.connect(mongoUriForConnect(process.env.MONGODB_URI!));

  const filter: Record<string, unknown> = {
    $or: [{ 'images.0': { $exists: true } }, { 'videos.0': { $exists: true } }],
  };
  if (status) filter.status = status;

  const query = Listing.find(filter)
    .select('_id title status images videos')
    .lean();
  if (limit) query.limit(limit);
  const listings = await query;

  console.log(
    `Checking ${listings.length} listing(s) with media… ` +
      `(${apply ? 'APPLY' : 'dry-run'}${cloudinaryOnly ? ', cloudinary-only' : ''})`
  );

  const isCloudinary = (u: string) => /res\.cloudinary\.com|cloudinary/i.test(u);

  const report: any[] = [];
  let checked = 0;
  let deadEntries = 0;
  let uncertainEntries = 0;
  let listingsFullyDead = 0;
  let listingsPartiallyDead = 0;
  let updated = 0;

  // Small concurrency pool over listings.
  let idx = 0;
  async function worker() {
    while (idx < listings.length) {
      const l = listings[idx++];
      const media: { arr: 'images' | 'videos'; e: MediaEntry }[] = [
        ...(l.images || []).map((e: MediaEntry) => ({ arr: 'images' as const, e })),
        ...(l.videos || []).map((e: MediaEntry) => ({ arr: 'videos' as const, e })),
      ];
      const deadKeys = new Set<number>();
      const itemReport: any = { _id: String(l._id), title: l.title, status: l.status, media: [] };

      for (const m of media) {
        const url = (m.e.url || '').trim();
        if (!url) continue;
        if (cloudinaryOnly && !isCloudinary(url)) {
          itemReport.media.push({ url, skipped: 'not-cloudinary' });
          continue;
        }
        const r = await checkUrl(url);
        checked++;
        const key = media.indexOf(m);
        if (r.verdict === 'dead') {
          deadEntries++;
          deadKeys.add(key);
        } else if (r.verdict === 'uncertain') {
          uncertainEntries++;
          if (includeUncertain) deadKeys.add(key);
        }
        itemReport.media.push({ url, verdict: r.verdict, status: r.status, err: r.err });
      }

      const deadCount = [...deadKeys].length;
      if (!deadCount) continue;

      const keep = (entries: MediaEntry[] | undefined, arr: 'images' | 'videos') =>
        (entries || []).filter((e, i) => {
          const mi = media.findIndex((m) => m.arr === arr && m.e === e);
          return !(mi >= 0 && deadKeys.has(mi)) && (e.url || '').trim().length > 0;
        });
      const newImages = keep(l.images, 'images');
      const newVideos = keep(l.videos, 'videos');
      const allGone = newImages.length === 0 && newVideos.length === 0;
      if (allGone) listingsFullyDead++;
      else listingsPartiallyDead++;
      itemReport.removed = deadCount;
      itemReport.becomesNoMedia = allGone;
      report.push(itemReport);

      if (apply) {
        await Listing.updateOne(
          { _id: l._id },
          { $set: { images: newImages, videos: newVideos } }
        );
        updated++;
        console.log(
          `  ✂ ${l.title?.slice(0, 60)} — removed ${deadCount} dead entr${deadCount === 1 ? 'y' : 'ies'}${allGone ? ' → no-media' : ''}`
        );
      } else {
        console.log(
          `  [dry] ${l.title?.slice(0, 60)} — ${deadCount} dead entr${deadCount === 1 ? 'y' : 'ies'}${allGone ? ' → would become no-media' : ''}`
        );
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  writeFileSync(REPORT_PATH, JSON.stringify({ generatedAt: new Date().toISOString(), apply, listings: report }, null, 2));

  console.log('\nSummary:', JSON.stringify({
    listingsScanned: listings.length,
    mediaChecked: checked,
    deadEntries,
    uncertainEntries,
    listingsBecomingNoMedia: listingsFullyDead,
    listingsPartiallyCleaned: listingsPartiallyDead,
    listingsUpdated: apply ? updated : 0,
    report: REPORT_PATH,
  }, null, 2));

  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
