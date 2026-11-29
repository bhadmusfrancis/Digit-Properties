/**
 * Cloudflare media layer — replaces Cloudinary.
 *
 * - Images: Cloudflare Images (uploads via API or direct-creator-upload URLs,
 *   delivery/transforms via imagedelivery.net variants). When Images creds are
 *   absent — or R2_STORE_IMAGES=true — images are stored in R2 instead and
 *   transformed via /cdn-cgi/image on the R2 public domain (see next-image.ts).
 * - Videos: Cloudflare R2 (S3 API; presigned PUT for browser uploads,
 *   multipart via @aws-sdk/lib-storage for server-side files).
 * - Video poster frames: ffmpeg (ffmpeg-static binary) — replaces Cloudinary
 *   `so_0` thumbnails since R2 does not transform video.
 *
 * This module is imported from Next.js API routes AND from tsx scripts
 * (scripts/lib/chat-import-utils.ts), so it must only use relative-free
 * imports and Node builtins — no `@/` alias.
 */
import { randomUUID } from 'crypto';
import { execFile } from 'child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Upload } from '@aws-sdk/lib-storage';

const CF_API_BASE = 'https://api.cloudflare.com/client/v4';
export const CF_IMAGES_HOST = 'imagedelivery.net';

function env(name: string): string {
  return (process.env[name] || '').trim();
}

export function cfImagesConfigured(): boolean {
  return Boolean(env('CF_ACCOUNT_ID') && env('CF_IMAGES_API_TOKEN') && env('NEXT_PUBLIC_CF_IMAGES_ACCOUNT_HASH'));
}

export function r2Configured(): boolean {
  return Boolean(
    env('CF_ACCOUNT_ID') &&
      env('CF_R2_ACCESS_KEY_ID') &&
      env('CF_R2_SECRET_ACCESS_KEY') &&
      env('CF_R2_BUCKET') &&
      env('NEXT_PUBLIC_R2_PUBLIC_BASE_URL')
  );
}

export function cfMediaConfigured(): boolean {
  return cfImagesConfigured() && r2Configured();
}

/** Store listing images in R2 instead of Cloudflare Images (no paid Images plan). */
export function storeImagesInR2(): boolean {
  if (env('R2_STORE_IMAGES').toLowerCase() === 'true') return r2Configured();
  return !cfImagesConfigured() && r2Configured();
}

// ---------------------------------------------------------------------------
// Cloudflare Images
// ---------------------------------------------------------------------------

/** Public delivery URL for an image id. `variant` defaults to `public`. */
export function cfImageDeliveryUrl(imageId: string, variant = 'public'): string {
  const hash = env('NEXT_PUBLIC_CF_IMAGES_ACCOUNT_HASH');
  return `https://${CF_IMAGES_HOST}/${hash}/${imageId}/${variant}`;
}

/**
 * Flexible-variant delivery URL (requires "Flexible variants" enabled on the
 * Images dashboard). Produces e.g. `.../<id>/w=800,fit=scale-down`.
 */
export function cfImageVariantUrl(
  imageId: string,
  opts: { width?: number; height?: number; fit?: 'scale-down' | 'cover' | 'contain' | 'crop' | 'pad' }
): string {
  const parts: string[] = [];
  if (opts.width) parts.push(`w=${Math.max(1, Math.round(opts.width))}`);
  if (opts.height) parts.push(`h=${Math.max(1, Math.round(opts.height))}`);
  if (opts.fit) parts.push(`fit=${opts.fit}`);
  const variant = parts.length ? parts.join(',') : 'public';
  return cfImageDeliveryUrl(imageId, variant);
}

export type CfImageUploadResult = { id: string; url: string };

type CfApiResult<T> = { success: boolean; result?: T; errors?: { message?: string }[] };

async function cfApiFetch<T>(pathPart: string, init: RequestInit): Promise<T> {
  const accountId = env('CF_ACCOUNT_ID');
  const token = env('CF_IMAGES_API_TOKEN');
  const res = await fetch(`${CF_API_BASE}/accounts/${accountId}/images${pathPart}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...(init.headers || {}) },
  });
  const json = (await res.json().catch(() => ({}))) as CfApiResult<T>;
  if (!res.ok || !json.success || !json.result) {
    const msg = json.errors?.[0]?.message || `Cloudflare Images HTTP ${res.status}`;
    throw new Error(msg);
  }
  return json.result;
}

/**
 * Issue a one-time direct-creator upload URL (browser POSTs the file to
 * `uploadURL` without credentials). Mirrors the old Cloudinary signature flow.
 */
export async function createCfImageDirectUpload(opts: {
  folder: string;
  fileName?: string;
}): Promise<{ id: string; uploadURL: string; deliveryUrl: string }> {
  const form = new FormData();
  form.append('requireSignedURLs', 'false');
  form.append('metadata', JSON.stringify({ folder: opts.folder, fileName: opts.fileName || '' }));
  const result = await cfApiFetch<{ id: string; uploadURL: string }>('/v2/direct_upload', {
    method: 'POST',
    body: form,
  });
  return { id: result.id, uploadURL: result.uploadURL, deliveryUrl: cfImageDeliveryUrl(result.id) };
}

/** Server-side image upload: raw buffer, remote URL, or base64 data. */
export async function uploadCfImage(
  input:
    | { buffer: Buffer; contentType: string; fileName?: string }
    | { url: string }
    | { base64: string; contentType: string },
  opts: { folder: string }
): Promise<CfImageUploadResult> {
  const form = new FormData();
  form.append('requireSignedURLs', 'false');
  form.append('metadata', JSON.stringify({ folder: opts.folder }));

  if ('url' in input) {
    form.append('url', input.url);
  } else {
    const buffer = 'buffer' in input ? input.buffer : Buffer.from(input.base64, 'base64');
    const contentType = input.contentType;
    const fileName =
      ('fileName' in input && input.fileName) || `upload.${extFromMime(contentType)}`;
    form.append('file', new Blob([new Uint8Array(buffer)], { type: contentType }), fileName);
  }

  const result = await cfApiFetch<{ id: string }>('/v1', { method: 'POST', body: form });
  return { id: result.id, url: cfImageDeliveryUrl(result.id) };
}

// ---------------------------------------------------------------------------
// Cloudflare R2 (videos + poster frames)
// ---------------------------------------------------------------------------

let _s3: S3Client | null = null;
function s3(): S3Client {
  if (!_s3) {
    _s3 = new S3Client({
      region: 'auto',
      endpoint: `https://${env('CF_ACCOUNT_ID')}.r2.cloudflarestorage.com`,
      forcePathStyle: true,
      credentials: {
        accessKeyId: env('CF_R2_ACCESS_KEY_ID'),
        secretAccessKey: env('CF_R2_SECRET_ACCESS_KEY'),
      },
    });
  }
  return _s3;
}

export function r2PublicUrl(key: string): string {
  const base = env('NEXT_PUBLIC_R2_PUBLIC_BASE_URL').replace(/\/+$/, '');
  return `${base}/${key.split('/').map(encodeURIComponent).join('/')}`;
}

export function r2KeyFor(folder: string, fileName: string): string {
  const ext = path.extname(fileName || '').toLowerCase() || '.bin';
  const safeFolder = folder.replace(/[^a-z0-9/_-]+/gi, '').replace(/^\/+|\/+$/g, '') || 'media';
  return `${safeFolder}/${randomUUID()}${ext}`;
}

/** Presigned PUT for direct browser video upload. */
export async function createR2PresignedPut(opts: {
  key: string;
  contentType: string;
}): Promise<{ uploadURL: string; publicUrl: string; key: string }> {
  const uploadURL = await getSignedUrl(
    s3(),
    new PutObjectCommand({
      Bucket: env('CF_R2_BUCKET'),
      Key: opts.key,
      ContentType: opts.contentType || 'application/octet-stream',
    }),
    { expiresIn: 900 }
  );
  return { uploadURL, publicUrl: r2PublicUrl(opts.key), key: opts.key };
}

/** Server-side object upload; lib-storage switches to multipart for large files. */
export async function uploadR2Object(opts: {
  key: string;
  body: Buffer | NodeJS.ReadableStream;
  contentType: string;
}): Promise<{ url: string; key: string }> {
  const upload = new Upload({
    client: s3(),
    params: {
      Bucket: env('CF_R2_BUCKET'),
      Key: opts.key,
      Body: opts.body as Buffer,
      ContentType: opts.contentType || 'application/octet-stream',
    },
    partSize: 6 * 1024 * 1024,
    queueSize: 2,
  });
  await upload.done();
  return { url: r2PublicUrl(opts.key), key: opts.key };
}

// ---------------------------------------------------------------------------
// Video poster frames (ffmpeg-static)
// ---------------------------------------------------------------------------

function extFromMime(mime: string): string {
  const m = (mime || '').toLowerCase();
  if (m.includes('png')) return 'png';
  if (m.includes('webp')) return 'webp';
  if (m.includes('mp4')) return 'mp4';
  if (m.includes('webm')) return 'webm';
  if (m.includes('quicktime')) return 'mov';
  if (m.includes('3gpp')) return '3gp';
  if (m.includes('matroska')) return 'mkv';
  if (m.includes('msvideo')) return 'avi';
  return 'jpg';
}

async function runFfmpegPoster(inputPath: string): Promise<Buffer | undefined> {
  let ffmpegPath: string | undefined;
  try {
    // webpackIgnore keeps the ~80MB binary out of serverless bundles; only
    // tsx scripts (chat import) resolve it.
    const mod = await import(/* webpackIgnore: true */ 'ffmpeg-static');
    ffmpegPath = (mod.default || mod) as unknown as string;
  } catch {
    return undefined;
  }
  if (!ffmpegPath) return undefined;

  const dir = mkdtempSync(path.join(tmpdir(), 'cf-poster-'));
  const outPath = path.join(dir, 'poster.jpg');
  try {
    await new Promise<void>((resolve, reject) => {
      execFile(
        ffmpegPath!,
        ['-y', '-ss', '0.5', '-i', inputPath, '-frames:v', '1', '-q:v', '4', outPath],
        { timeout: 60_000 },
        (err) => (err ? reject(err) : resolve())
      );
    });
    return readFileSync(outPath);
  } catch {
    return undefined;
  } finally {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}

/** Extract a JPEG first-frame poster from a video file on disk. */
export async function videoPosterFromFile(filePath: string): Promise<Buffer | undefined> {
  return runFfmpegPoster(filePath);
}

/** Extract a JPEG first-frame poster from an in-memory video buffer (writes a temp file). */
export async function videoPosterFromBuffer(
  buffer: Buffer,
  ext = '.mp4'
): Promise<Buffer | undefined> {
  const dir = mkdtempSync(path.join(tmpdir(), 'cf-poster-in-'));
  const inPath = path.join(dir, `in${ext.startsWith('.') ? ext : `.${ext}`}`);
  try {
    writeFileSync(inPath, buffer);
    return await runFfmpegPoster(inPath);
  } catch {
    return undefined;
  } finally {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}

/**
 * Downscale an image to maxWidth (default 1920, matching the old Cloudinary
 * `w_1920,c_limit,q_auto` upload transform). Preserves format; returns the
 * original buffer when already small enough or when sharp is unavailable.
 */
export async function downscaleListingImage(
  buffer: Buffer,
  maxWidth = 1920
): Promise<{ buffer: Buffer; contentType: string }> {
  try {
    const sharp = (await import('sharp')).default;
    const img = sharp(buffer, { failOn: 'none' }).rotate();
    const meta = await img.metadata();
    if ((meta.width ?? 0) <= maxWidth) return { buffer, contentType: '' };
    const format = meta.format === 'png' ? 'png' : meta.format === 'webp' ? 'webp' : 'jpeg';
    const out = await img
      .resize({ width: maxWidth, withoutEnlargement: true })
      .toFormat(format, { quality: 85 })
      .toBuffer();
    return { buffer: out, contentType: `image/${format === 'jpeg' ? 'jpeg' : format}` };
  } catch {
    return { buffer, contentType: '' };
  }
}

// ---------------------------------------------------------------------------
// Combined helpers (used by scripts + /api/upload)
// ---------------------------------------------------------------------------

export type CfListingMediaResult = { url: string; public_id: string; thumbnail?: string };

/**
 * Upload a listing image (Cloudflare Images) or video (R2 + JPEG poster to R2).
 * `public_id` is the CF image id or the R2 object key.
 */
export async function uploadListingMedia(opts: {
  buffer: Buffer;
  fileName: string;
  contentType: string;
  kind: 'image' | 'video';
  folder?: string;
}): Promise<CfListingMediaResult> {
  const folder = opts.folder || 'listings';

  if (opts.kind === 'image') {
    const scaled = await downscaleListingImage(opts.buffer);
    if (storeImagesInR2()) {
      const key = r2KeyFor(folder, opts.fileName);
      const up = await uploadR2Object({
        key,
        body: scaled.buffer,
        contentType: scaled.contentType || opts.contentType,
      });
      return { url: up.url, public_id: key };
    }
    const up = await uploadCfImage(
      {
        buffer: scaled.buffer,
        contentType: scaled.contentType || opts.contentType,
        fileName: opts.fileName,
      },
      { folder }
    );
    return { url: up.url, public_id: up.id };
  }

  const key = r2KeyFor(folder, opts.fileName);
  const video = await uploadR2Object({ key, body: opts.buffer, contentType: opts.contentType });

  let thumbnail: string | undefined;
  const poster = await videoPosterFromBuffer(opts.buffer, path.extname(opts.fileName) || '.mp4');
  if (poster) {
    const posterKey = r2KeyFor('listings/posters', `${path.parse(key).name}.jpg`);
    const up = await uploadR2Object({ key: posterKey, body: poster, contentType: 'image/jpeg' });
    thumbnail = up.url;
  }

  return { url: video.url, public_id: key, thumbnail };
}
