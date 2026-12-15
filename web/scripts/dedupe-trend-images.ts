/**
 * One-off: ensure no two trend posts illustrate the same media.
 *
 * 1. Backfill `imageOriginalUrl` := `imageUrl` where missing (dedupe key going
 *    forward — resolveTrendImage rehosts media, so the original link is what
 *    identifies the underlying asset).
 * 2. Group posts by imageUrl; within a group keep the oldest post's hero,
 *    clear `imageUrl` on the rest (UI falls back to TextPicture).
 *
 * Usage:
 *   npx tsx scripts/dedupe-trend-images.ts          # dry run
 *   npx tsx scripts/dedupe-trend-images.ts --apply
 */
import { config } from 'dotenv';
import mongoose from 'mongoose';
import Trend from '../src/models/Trend';

config({ path: '.env.local' });

const APPLY = process.argv.includes('--apply');

async function main() {
  if (!process.env.MONGODB_URI) {
    console.error('MONGODB_URI missing (set in .env.local)');
    process.exit(1);
  }
  await mongoose.connect(process.env.MONGODB_URI);

  const posts = await Trend.find({})
    .select('title slug imageUrl imageOriginalUrl publishedAt createdAt')
    .sort({ createdAt: 1 })
    .lean();

  // 1) Backfill the dedupe key first (even for posts about to lose their hero —
  //    they DID use that media, so future posts must not pick it again).
  let backfilled = 0;
  for (const p of posts) {
    if (p.imageUrl && !p.imageOriginalUrl) {
      if (APPLY) await Trend.updateOne({ _id: p._id }, { $set: { imageOriginalUrl: p.imageUrl } });
      backfilled++;
    }
  }
  console.log(`${backfilled} post(s) ${APPLY ? 'backfilled' : 'would backfill'} imageOriginalUrl`);

  // 2) Clear hero on every post after the first that shares an imageUrl.
  const byImage = new Map<string, typeof posts>();
  for (const p of posts) {
    const url = p.imageUrl?.trim();
    if (!url) continue;
    const g = byImage.get(url) ?? [];
    g.push(p);
    byImage.set(url, g);
  }

  let cleared = 0;
  for (const [url, group] of byImage) {
    if (group.length < 2) continue;
    const [, ...losers] = group; // posts sorted oldest-first — keep the first.
    console.log(`dup (${group.length}): ${url.slice(0, 90)}`);
    for (const p of losers) {
      console.log(`  - clear ${p.slug}`);
      if (APPLY) await Trend.updateOne({ _id: p._id }, { $unset: { imageUrl: 1 } });
      cleared++;
    }
  }
  console.log(`${cleared} duplicate hero image(s) ${APPLY ? 'cleared' : 'would clear'}`);

  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
