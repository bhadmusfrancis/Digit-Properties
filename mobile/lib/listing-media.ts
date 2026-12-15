/** Card/gallery media helpers — mirrors web/src/lib/listing-default-image.ts. */

export type ListingVideoRef = { url?: string; public_id?: string; thumbnail?: string };
export type ListingImageRef = { url?: string; public_id?: string };

const CLOUDINARY_HOST = 'res.cloudinary.com';

export function isVideoUrl(url: string): boolean {
  const u = (url || '').split('?')[0].toLowerCase();
  if (!u) return false;
  // Cloudinary frame thumbnails (so_0 / f_jpg) are images, not playable video.
  if (u.includes(CLOUDINARY_HOST) && u.includes('/video/upload/')) {
    if (/\/video\/upload\/[^/]*so_\d/i.test(u) || /\bf_(?:jpg|jpeg|webp|png)\b/.test(u)) return false;
    return true;
  }
  return /\.(mp4|webm|mov|m4v|ogg|ogv|mkv|avi)$/.test(u);
}

function cloudinaryCloudNameFromUrl(url: string): string | null {
  const m = url.match(/\/\/res\.cloudinary\.com\/([^/]+)\//i);
  return m?.[1] ? decodeURIComponent(m[1]) : null;
}

function cloudinaryVideoPublicIdFromUrl(url: string): string | null {
  const m = url.match(/\/video\/upload\/(?:v\d+\/)?([^?#]+)/i);
  if (!m?.[1]) return null;
  return decodeURIComponent(m[1]).replace(/\.(mp4|webm|mov|mkv|avi|m4v)$/i, '') || null;
}

/** Poster frame for a listing video: explicit thumbnail first, else Cloudinary first-frame. */
export function getListingVideoThumbnail(video: ListingVideoRef): string | null {
  const thumb = typeof video.thumbnail === 'string' ? video.thumbnail.trim() : '';
  if (thumb) return thumb;
  const url = typeof video.url === 'string' ? video.url.trim() : '';
  let publicId = typeof video.public_id === 'string' ? video.public_id.trim() : '';
  if (!publicId && url.includes(CLOUDINARY_HOST)) {
    publicId = cloudinaryVideoPublicIdFromUrl(url) ?? '';
  }
  if (!publicId || !url.includes(CLOUDINARY_HOST)) return null;
  const cloud = cloudinaryCloudNameFromUrl(url);
  if (!cloud) return null;
  return `https://${CLOUDINARY_HOST}/${cloud}/video/upload/so_0,f_jpg,q_auto,c_limit,w_1920/${publicId}`;
}

/** True when the listing has playable video media (incl. legacy video URLs saved in images[]). */
export function listingHasVideoMedia(
  images?: ListingImageRef[] | undefined,
  videos?: ListingVideoRef[] | undefined
): boolean {
  if ((videos ?? []).some((v) => !!(v?.url?.trim() || v?.public_id?.trim()))) return true;
  return (images ?? []).some((img) => !!img?.url && isVideoUrl(img.url));
}

/**
 * Card / preview image: first real photo wins; video-only listings use the video poster
 * (explicit thumbnail or derived Cloudinary frame). Null → caller renders placeholder.
 */
export function getListingCardImage(
  images?: ListingImageRef[] | undefined,
  videos?: ListingVideoRef[] | undefined
): string | null {
  const still = images?.find((i) => i?.url?.trim() && !isVideoUrl(i.url || ''))?.url;
  if (still) return still;

  const firstVid =
    videos?.find((v) => v?.url?.trim() || v?.public_id?.trim()) ??
    images?.filter((i) => i?.url?.trim()).map((i) => ({ url: i.url })).find((i) => i.url && isVideoUrl(i.url));
  return firstVid ? getListingVideoThumbnail(firstVid) : null;
}
