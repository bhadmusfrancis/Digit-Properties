/**
 * Archive EVERY asset in the Cloudinary account to R2 — including orphaned
 * files that no Mongo document references. Preserves the Cloudinary public_id
 * as the R2 object key under `cloudinary-archive/<resource_type>/`.
 *
 * This is a backup/sweep step, not a delete: Cloudinary assets are left in
 * place so URLs already published on social media keep working (they cannot
 * be redirected — res.cloudinary.com is Cloudinary's domain).
 *
 * Writes scripts/cloudinary-archive-manifest.json mapping public_id → R2 key
 * so re-runs resume where they stopped (Admin API is rate-limited ~500
 * requests/hour on free plans).
 *
 * Usage:
 *   npx tsx scripts/archive-cloudinary-account.ts            # dry run — usage + counts
 *   npx tsx scripts/archive-cloudinary-account.ts --apply    # archive to R2
 *   npx tsx scripts/archive-cloudinary-account.ts --apply --limit 200
 *   npx tsx scripts/archive-cloudinary-account.ts --apply --types image,video
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'fs';
import path from 'path';

const MANIFEST_PATH = path.resolve(process.cwd(), 'scripts', 'cloudinary-archive-manifest.json');
const ARCHIVE_PREFIX = 'cloudinary-archive';
const PAGE_SIZE = 500;
/** Be polite to the Admin API hourly rate limit. */
const PAGE_DELAY_MS = 400;
const DOWNLOAD_CONCURRENCY = 4;

function parseArgs() {
  const argv = process.argv.slice(2);
  const limitIdx = argv.indexOf('--limit');
  const typesIdx = argv.indexOf('--types');
  return {
    apply: argv.includes('--apply'),
    limit: limitIdx >= 0 ? Number(argv[limitIdx + 1]) || 0 : 0,
    types: typesIdx >= 0 ? (argv[typesIdx + 1] || '').split(',').map((s) => s.trim()).filter(Boolean) : ['image', 'video', 'raw'],
  };
}

function loadManifest(): Record<string, string> {
  try {
    return existsSync(MANIFEST_PATH) ? JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) : {};
  } catch {
    return {};
  }
}

function saveManifest(m: Record<string, string>) {
  mkdirSync(path.dirname(MANIFEST_PATH), { recursive: true });
  writeFileSync(MANIFEST_PATH, JSON.stringify(m, null, 2));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function downloadBuffer(url: string, timeoutMs = 300_000): Promise<Buffer> {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`download HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

async function main() {
  const { apply, limit, types } = parseArgs();
  const { config } = await import('dotenv');
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (existsSync(envPath)) config({ path: envPath });

  const cloudinary = (await import('cloudinary')).v2;
  cloudinary.config({
    cloud_name: process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
  if (!process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) {
    console.error('Cloudinary env vars missing (NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET)');
    process.exit(1);
  }

  const { uploadR2Object } = await import('../src/lib/cf-media');
  if (apply) {
    const missing = ['CF_ACCOUNT_ID', 'CF_R2_ACCESS_KEY_ID', 'CF_R2_SECRET_ACCESS_KEY', 'CF_R2_BUCKET', 'NEXT_PUBLIC_R2_PUBLIC_BASE_URL'].filter(
      (k) => !process.env[k]
    );
    if (missing.length) {
      console.error(`Missing env vars: ${missing.join(', ')}`);
      process.exit(1);
    }
  }

  // Account usage first — tells us whether the free plan can keep serving
  // already-published social URLs (25 credits/mo ≈ 25 GB storage+bandwidth+transforms combined).
  try {
    const usage = await cloudinary.api.usage();
    console.log('Cloudinary usage:', JSON.stringify({
      plan: usage.plan,
      objects: usage.objects?.usage,
      resources: usage.resources,
      storage_bytes: usage.storage?.usage,
      bandwidth_bytes: usage.bandwidth?.usage,
      transformations: usage.transformations?.usage,
      credits_percent: usage.credits?.usage_percent,
    }, null, 2));
  } catch (e) {
    console.warn('usage() failed:', e instanceof Error ? e.message : e);
  }

  const manifest = loadManifest();
  const stats = { listed: 0, archived: 0, skipped: 0, failed: 0 };
  let remaining = limit || Infinity;

  for (const resourceType of types as ('image' | 'video' | 'raw')[]) {
    let nextCursor: string | undefined;
    do {
      const page: { resources: { public_id: string; secure_url: string; format?: string; bytes?: number; resource_type: string }[]; next_cursor?: string } =
        await cloudinary.api.resources({
          resource_type: resourceType,
          type: 'upload',
          max_results: PAGE_SIZE,
          next_cursor: nextCursor,
        });
      nextCursor = page.next_cursor;

      // Small pool of parallel downloads per page
      for (let i = 0; i < page.resources.length && remaining > 0; i += DOWNLOAD_CONCURRENCY) {
        const batch = page.resources.slice(i, i + DOWNLOAD_CONCURRENCY);
        await Promise.all(
          batch.map(async (res) => {
            if (remaining <= 0) return;
            stats.listed++;
            const key = `${ARCHIVE_PREFIX}/${resourceType}/${res.public_id}${res.format ? `.${res.format}` : ''}`;
            const manifestId = `${resourceType}:${res.public_id}`;
            if (manifest[manifestId]) {
              stats.skipped++;
              return;
            }
            remaining--;
            if (!apply) return;
            try {
              const buffer = await downloadBuffer(res.secure_url);
              await uploadR2Object({
                key,
                body: buffer,
                contentType:
                  resourceType === 'image'
                    ? `image/${(res.format || 'jpeg') === 'jpg' ? 'jpeg' : res.format || 'jpeg'}`
                    : resourceType === 'video'
                      ? `video/${res.format === 'mov' ? 'quicktime' : res.format || 'mp4'}`
                      : 'application/octet-stream',
              });
              manifest[manifestId] = key;
              stats.archived++;
              if (stats.archived % 25 === 0) {
                saveManifest(manifest);
                console.log(`archived ${stats.archived}… (last: ${key})`);
              }
            } catch (e) {
              stats.failed++;
              console.error(`  FAIL ${manifestId}:`, e instanceof Error ? e.message : e);
            }
          })
        );
      }
      if (remaining <= 0) break;
      await sleep(PAGE_DELAY_MS);
    } while (nextCursor);
    if (remaining <= 0) break;
  }

  saveManifest(manifest);
  console.log(JSON.stringify({ mode: apply ? 'apply' : 'dry-run', ...stats, manifestPath: MANIFEST_PATH }, null, 2));
  if (!apply) console.log('Re-run with --apply to archive.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
