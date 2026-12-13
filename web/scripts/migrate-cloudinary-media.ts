/**
 * Migrate existing Cloudinary-hosted listing media to Cloudflare (Images + R2).
 *
 * Scans Listings for `res.cloudinary.com` URLs in `images` / `videos`, downloads
 * each asset, re-uploads it (images → Cloudflare Images, videos → R2 plus an
 * ffmpeg poster frame), and rewrites the document in place. Non-Cloudinary URLs
 * are left untouched. Safe to re-run: migrated entries no longer match.
 *
 * Usage:
 *   npx tsx scripts/migrate-cloudinary-media.ts            # dry run — counts + previews
 *   npx tsx scripts/migrate-cloudinary-media.ts --apply    # perform migration
 *   npx tsx scripts/migrate-cloudinary-media.ts --apply --limit 25
 */
import { existsSync } from 'fs';
import path from 'path';

function parseArgs() {
  const argv = process.argv.slice(2);
  const limitIdx = argv.indexOf('--limit');
  return {
    apply: argv.includes('--apply'),
    limit: limitIdx >= 0 ? Number(argv[limitIdx + 1]) || 0 : 0,
  };
}

/** Strip the transform segment so we fetch the stored original. */
function cloudinaryOriginalUrl(url: string): string {
  const m = url.match(/^(https?:\/\/res\.cloudinary\.com\/[^/]+\/(?:image|video)\/upload)\/(.+)$/i);
  if (!m) return url;
  const [, prefix, rest] = m;
  const parts = rest.split('/');
  // Drop a leading transform segment (contains '_' params, no '.' extension).
  if (parts.length > 1 && /[a-z]_[a-z0-9]/i.test(parts[0]) && !parts[0].includes('.')) {
    parts.shift();
  }
  return `${prefix}/${parts.join('/')}`;
}

async function downloadBuffer(url: string, timeoutMs = 120_000): Promise<Buffer> {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`download HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

function looksLikeVideoRef(ref: { url?: string }, isVideoBucket: boolean): boolean {
  const clean = (ref.url || '').split('?')[0].toLowerCase();
  return (
    isVideoBucket ||
    /\.(mp4|webm|mov|m4v|mkv|avi|3gp)$/.test(clean) ||
    clean.includes('/video/upload/')
  );
}

async function main() {
  const { apply, limit } = parseArgs();
  const { config } = await import('dotenv');
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (existsSync(envPath)) config({ path: envPath });

  const { uploadListingMedia } = await import('../src/lib/cf-media');
  const { mongoUriForConnect } = await import('./lib/mongo-uri');

  if (!process.env.MONGODB_URI) {
    console.error('MONGODB_URI missing (set in .env.local)');
    process.exit(1);
  }
  if (apply) {
    const missing = [
      'CF_ACCOUNT_ID',
      'CF_R2_ACCESS_KEY_ID',
      'CF_R2_SECRET_ACCESS_KEY',
      'CF_R2_BUCKET',
      'NEXT_PUBLIC_R2_PUBLIC_BASE_URL',
    ].filter((k) => !process.env[k]);
    if (missing.length) {
      console.error(`Missing env vars: ${missing.join(', ')}`);
      process.exit(1);
    }
  }

  const mongoose = (await import('mongoose')).default;
  const Listing = (await import('../src/models/Listing')).default;
  await mongoose.connect(mongoUriForConnect(process.env.MONGODB_URI));

  const query = {
    $or: [
      { 'images.url': /res\.cloudinary\.com/i },
      { 'videos.url': /res\.cloudinary\.com/i },
    ],
  };

  const cursor = Listing.find(query)
    .select('_id slug title images videos')
    .limit(limit || 0)
    .lean()
    .cursor();

  let scanned = 0;
  let updated = 0;
  let mediaMoved = 0;
  let mediaFailed = 0;

  for await (const doc of cursor) {
    scanned++;
    const images = (doc.images ?? []) as { public_id?: string; url?: string }[];
    const videos = (doc.videos ?? []) as { public_id?: string; url?: string; thumbnail?: string }[];

    const migrateRef = async (
      ref: { public_id?: string; url?: string; thumbnail?: string },
      kind: 'image' | 'video'
    ) => {
      const url = (ref.url || '').trim();
      if (!url.includes('res.cloudinary.com')) return ref; // already migrated or external
      const source = cloudinaryOriginalUrl(url);
      const buffer = await downloadBuffer(source);
      const ext = path.extname(new URL(source).pathname) || (kind === 'video' ? '.mp4' : '.jpg');
      const up = await uploadListingMedia({
        buffer,
        fileName: `migrated${ext}`,
        contentType:
          kind === 'video'
            ? `video/${ext.replace('.', '') === 'mov' ? 'quicktime' : ext.replace('.', '') || 'mp4'}`
            : `image/${ext.replace('.', '') === 'jpg' ? 'jpeg' : ext.replace('.', '') || 'jpeg'}`,
        kind,
      });
      return { url: up.url, public_id: up.public_id, ...(up.thumbnail ? { thumbnail: up.thumbnail } : {}) };
    };

    const newImages: typeof images = [];
    const newVideos: typeof videos = [];
    let changed = false;
    let failed = false;

    for (const img of images) {
      if (looksLikeVideoRef(img, false)) {
        // Legacy: video URL stored under images[] — move it to videos[].
        try {
          const up = apply
            ? await migrateRef(img, 'video')
            : { url: `cf:${img.url}`, public_id: img.public_id || '' };
          newVideos.push(up as (typeof videos)[number]);
          changed = true;
        } catch (e) {
          failed = true;
          mediaFailed++;
          console.error(`  FAIL video-in-images ${img.url}:`, e instanceof Error ? e.message : e);
          newImages.push(img);
        }
        continue;
      }
      if (!(img.url || '').includes('res.cloudinary.com')) {
        newImages.push(img);
        continue;
      }
      try {
        const up = apply ? await migrateRef(img, 'image') : { url: `cf:${img.url}`, public_id: img.public_id || '' };
        newImages.push(up);
        changed = true;
        mediaMoved++;
      } catch (e) {
        failed = true;
        mediaFailed++;
        console.error(`  FAIL image ${img.url}:`, e instanceof Error ? e.message : e);
        newImages.push(img);
      }
    }

    for (const vid of videos) {
      if (!(vid.url || '').includes('res.cloudinary.com')) {
        newVideos.push(vid);
        continue;
      }
      try {
        const up = apply ? await migrateRef(vid, 'video') : { url: `cf:${vid.url}`, public_id: vid.public_id || '' };
        newVideos.push(up);
        changed = true;
        mediaMoved++;
      } catch (e) {
        failed = true;
        mediaFailed++;
        console.error(`  FAIL video ${vid.url}:`, e instanceof Error ? e.message : e);
        newVideos.push(vid);
      }
    }

    if (changed && apply && !failed) {
      await Listing.updateOne({ _id: doc._id }, { $set: { images: newImages, videos: newVideos } });
      updated++;
      console.log(`migrated listing ${doc.slug ?? doc._id} (${mediaMoved} media so far)`);
    } else if (changed && apply && failed) {
      console.warn(`partial failure on ${doc.slug ?? doc._id} — leaving doc unchanged`);
    }
  }

  console.log(
    JSON.stringify(
      { mode: apply ? 'apply' : 'dry-run', scanned, listingsUpdated: updated, mediaMoved, mediaFailed },
      null,
      2
    )
  );
  if (!apply) console.log('Re-run with --apply to migrate.');
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
