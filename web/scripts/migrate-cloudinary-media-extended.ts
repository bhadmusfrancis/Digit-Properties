/**
 * Extended Cloudinary → Cloudflare migration for non-listing collections.
 *
 * Companion to scripts/migrate-cloudinary-media.ts (which only handles
 * Listing.images/videos). Rewrites res.cloudinary.com URLs stored on:
 *
 *   users                 image, idFrontUrl, idBackUrl, livenessCentreImageUrl
 *   trends                imageUrl
 *   userads               media.url (image or video)
 *   verificationrequests  documentUrls[]
 *   claims                proofUrls[]
 *   banners               imageUrl
 *
 * Same semantics as the listing script: fetch the stored original (transform
 * segment stripped), re-upload via cf-media (images → Cloudflare Images,
 * videos → R2 + ffmpeg poster), rewrite the doc in place. Safe to re-run.
 *
 * Usage:
 *   npx tsx scripts/migrate-cloudinary-media-extended.ts            # dry run
 *   npx tsx scripts/migrate-cloudinary-media-extended.ts --apply    # perform
 *   npx tsx scripts/migrate-cloudinary-media-extended.ts --apply --limit 25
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

function cloudinaryOriginalUrl(url: string): string {
  const m = url.match(/^(https?:\/\/res\.cloudinary\.com\/[^/]+\/(?:image|video)\/upload)\/(.+)$/i);
  if (!m) return url;
  const [, prefix, rest] = m;
  const parts = rest.split('/');
  if (parts.length > 1 && /[a-z]_[a-z0-9]/i.test(parts[0]) && !parts[0].includes('.')) {
    parts.shift();
  }
  return `${prefix}/${parts.join('/')}`;
}

function isCloudinary(url: string | undefined | null): url is string {
  return typeof url === 'string' && url.includes('res.cloudinary.com');
}

function looksLikeVideo(url: string): boolean {
  const clean = url.split('?')[0].toLowerCase();
  return /\.(mp4|webm|mov|m4v|mkv|avi|3gp)$/.test(clean) || clean.includes('/video/upload/');
}

async function downloadBuffer(url: string, timeoutMs = 120_000): Promise<Buffer> {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`download HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

type UploadFn = (opts: {
  buffer: Buffer;
  fileName: string;
  contentType: string;
  kind: 'image' | 'video';
  folder?: string;
}) => Promise<{ url: string; public_id: string; thumbnail?: string }>;

let mediaMoved = 0;
let mediaFailed = 0;
let applyMode = false;
let uploadListingMedia: UploadFn;

/** Migrate a single URL. Returns the replacement URL (or original on failure/dry-run). */
async function migrateUrl(url: string, folder: string, label: string): Promise<string> {
  if (!isCloudinary(url)) return url;
  const kind: 'image' | 'video' = looksLikeVideo(url) ? 'video' : 'image';
  if (!applyMode) {
    mediaMoved++;
    return `cf:${url}`;
  }
  try {
    const source = cloudinaryOriginalUrl(url);
    const buffer = await downloadBuffer(source);
    const ext = path.extname(new URL(source).pathname) || (kind === 'video' ? '.mp4' : '.jpg');
    const e = ext.replace('.', '');
    const up = await uploadListingMedia({
      buffer,
      fileName: `migrated${ext}`,
      contentType:
        kind === 'video'
          ? `video/${e === 'mov' ? 'quicktime' : e || 'mp4'}`
          : `image/${e === 'jpg' ? 'jpeg' : e || 'jpeg'}`,
      kind,
      folder,
    });
    mediaMoved++;
    return up.url;
  } catch (e) {
    mediaFailed++;
    console.error(`  FAIL ${label} ${url}:`, e instanceof Error ? e.message : e);
    return url;
  }
}

/** Migrate a URL, returning { url, thumbnail } pairs for video refs (userads.media). */
async function migrateMediaRef(
  ref: { public_id?: string; url?: string; type?: string },
  folder: string,
  label: string
): Promise<{ public_id?: string; url: string; type?: string; thumbnail?: string }> {
  const url = (ref.url || '').trim();
  if (!isCloudinary(url)) return { ...ref, url };
  const kind: 'image' | 'video' = ref.type === 'video' || looksLikeVideo(url) ? 'video' : 'image';
  if (!applyMode) {
    mediaMoved++;
    return { ...ref, url: `cf:${url}` };
  }
  try {
    const source = cloudinaryOriginalUrl(url);
    const buffer = await downloadBuffer(source);
    const ext = path.extname(new URL(source).pathname) || (kind === 'video' ? '.mp4' : '.jpg');
    const e = ext.replace('.', '');
    const up = await uploadListingMedia({
      buffer,
      fileName: `migrated${ext}`,
      contentType:
        kind === 'video'
          ? `video/${e === 'mov' ? 'quicktime' : e || 'mp4'}`
          : `image/${e === 'jpg' ? 'jpeg' : e || 'jpeg'}`,
      kind,
      folder,
    });
    mediaMoved++;
    return { ...ref, url: up.url, public_id: up.public_id, ...(up.thumbnail ? { thumbnail: up.thumbnail } : {}) };
  } catch (e) {
    mediaFailed++;
    console.error(`  FAIL ${label} ${url}:`, e instanceof Error ? e.message : e);
    return { ...ref, url };
  }
}

async function main() {
  const { apply, limit } = parseArgs();
  applyMode = apply;
  const { config } = await import('dotenv');
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (existsSync(envPath)) config({ path: envPath });

  ({ uploadListingMedia } = await import('../src/lib/cf-media'));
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
  const User = (await import('../src/models/User')).default;
  const Trend = (await import('../src/models/Trend')).default;
  const UserAd = (await import('../src/models/UserAd')).default;
  const VerificationRequest = (await import('../src/models/VerificationRequest')).default;
  const Claim = (await import('../src/models/Claim')).default;
  const Banner = (await import('../src/models/Banner')).default;
  await mongoose.connect(mongoUriForConnect(process.env.MONGODB_URI));

  const stats: Record<string, { scanned: number; updated: number }> = {};
  const stat = (name: string) => (stats[name] ??= { scanned: 0, updated: 0 });

  // ---------------- users: image, idFrontUrl, idBackUrl, livenessCentreImageUrl
  {
    const fields: { field: string; folder: string }[] = [
      { field: 'image', folder: 'avatars' },
      { field: 'idFrontUrl', folder: 'verification' },
      { field: 'idBackUrl', folder: 'verification' },
      { field: 'livenessCentreImageUrl', folder: 'liveness' },
    ];
    const s = stat('users');
    const cursor = User.find({
      $or: fields.map((f) => ({ [f.field]: /res\.cloudinary\.com/i })),
    })
      .select('_id ' + fields.map((f) => f.field).join(' '))
      .limit(limit || 0)
      .lean()
      .cursor();
    for await (const doc of cursor) {
      s.scanned++;
      const set: Record<string, string> = {};
      for (const { field, folder } of fields) {
        const url = (doc as Record<string, unknown>)[field] as string | undefined;
        if (!isCloudinary(url)) continue;
        const next = await migrateUrl(url, folder, `user.${field}`);
        if (next !== url) set[field] = next;
      }
      if (Object.keys(set).length && apply && !Object.values(set).some((v) => isCloudinary(v))) {
        await User.updateOne({ _id: doc._id }, { $set: set });
        s.updated++;
      } else if (Object.keys(set).length && apply) {
        // partial failure: write only successfully migrated fields
        const good = Object.fromEntries(Object.entries(set).filter(([, v]) => !isCloudinary(v)));
        if (Object.keys(good).length) {
          await User.updateOne({ _id: doc._id }, { $set: good });
          s.updated++;
        }
      }
    }
  }

  // ---------------- trends: imageUrl
  {
    const s = stat('trends');
    const cursor = Trend.find({ imageUrl: /res\.cloudinary\.com/i })
      .select('_id imageUrl')
      .limit(limit || 0)
      .lean()
      .cursor();
    for await (const doc of cursor) {
      s.scanned++;
      const next = await migrateUrl(doc.imageUrl || '', 'trends', 'trend.imageUrl');
      if (apply && next !== doc.imageUrl && !isCloudinary(next)) {
        await Trend.updateOne({ _id: doc._id }, { $set: { imageUrl: next } });
        s.updated++;
      }
    }
  }

  // ---------------- userads: media.url (image or video)
  {
    const s = stat('userads');
    const cursor = UserAd.find({ 'media.url': /res\.cloudinary\.com/i })
      .select('_id media')
      .limit(limit || 0)
      .lean()
      .cursor();
    for await (const doc of cursor) {
      s.scanned++;
      const media = doc.media as { public_id?: string; url?: string; type?: 'image' | 'video' } | undefined;
      if (!media?.url || !isCloudinary(media.url)) continue;
      const next = await migrateMediaRef(media, 'ads', 'userad.media');
      if (apply && next.url !== media.url && !isCloudinary(next.url)) {
        await UserAd.updateOne({ _id: doc._id }, { $set: { media: next } });
        s.updated++;
      }
    }
  }

  // ---------------- verificationrequests: documentUrls[]
  {
    const s = stat('verificationrequests');
    const cursor = VerificationRequest.find({ documentUrls: /res\.cloudinary\.com/i })
      .select('_id documentUrls')
      .limit(limit || 0)
      .lean()
      .cursor();
    for await (const doc of cursor) {
      s.scanned++;
      const urls = (doc.documentUrls ?? []) as string[];
      let changed = false;
      const next: string[] = [];
      for (const url of urls) {
        const n = await migrateUrl(url, 'verification', 'verificationrequest.documentUrls');
        next.push(n);
        if (n !== url) changed = true;
      }
      if (apply && changed && !next.some(isCloudinary)) {
        await VerificationRequest.updateOne({ _id: doc._id }, { $set: { documentUrls: next } });
        s.updated++;
      }
    }
  }

  // ---------------- claims: proofUrls[]
  {
    const s = stat('claims');
    const cursor = Claim.find({ proofUrls: /res\.cloudinary\.com/i })
      .select('_id proofUrls')
      .limit(limit || 0)
      .lean()
      .cursor();
    for await (const doc of cursor) {
      s.scanned++;
      const urls = (doc.proofUrls ?? []) as string[];
      let changed = false;
      const next: string[] = [];
      for (const url of urls) {
        const n = await migrateUrl(url, 'claims', 'claim.proofUrls');
        next.push(n);
        if (n !== url) changed = true;
      }
      if (apply && changed && !next.some(isCloudinary)) {
        await Claim.updateOne({ _id: doc._id }, { $set: { proofUrls: next } });
        s.updated++;
      }
    }
  }

  // ---------------- banners: imageUrl
  {
    const s = stat('banners');
    const cursor = Banner.find({ imageUrl: /res\.cloudinary\.com/i })
      .select('_id imageUrl')
      .limit(limit || 0)
      .lean()
      .cursor();
    for await (const doc of cursor) {
      s.scanned++;
      const next = await migrateUrl(doc.imageUrl || '', 'banners', 'banner.imageUrl');
      if (apply && next !== doc.imageUrl && !isCloudinary(next)) {
        await Banner.updateOne({ _id: doc._id }, { $set: { imageUrl: next } });
        s.updated++;
      }
    }
  }

  console.log(
    JSON.stringify(
      { mode: apply ? 'apply' : 'dry-run', collections: stats, mediaMoved, mediaFailed },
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
