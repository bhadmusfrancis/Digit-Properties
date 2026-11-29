import { downscaleListingImage, uploadCfImage } from '@/lib/cf-media';

const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_SIZE = 10 * 1024 * 1024; // 10MB

/** Upload a single ID image (File/Blob) to Cloudflare Images verification folder. Returns delivery URL. */
export async function uploadIdImage(file: File | Blob): Promise<string> {
  const f = file as File;
  const type = f.type ?? (file as Blob).type ?? '';
  if (!ALLOWED.includes(type)) {
    throw new Error('ID image must be JPEG, PNG or WebP.');
  }
  const size = f.size ?? (file as Blob).size ?? 0;
  if (size > MAX_SIZE) {
    throw new Error('ID image max 10MB.');
  }
  const bytes = await file.arrayBuffer();
  const scaled = await downscaleListingImage(Buffer.from(bytes));
  const up = await uploadCfImage(
    {
      buffer: scaled.buffer,
      contentType: scaled.contentType || type,
      fileName: f.name || 'id-image.jpg',
    },
    { folder: 'verification' }
  );
  return up.url;
}
