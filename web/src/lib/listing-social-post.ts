import { SOCIAL_LINKS } from '@/lib/constants';
import { isVideoUrl } from '@/lib/listing-default-image';
import { isDownloadableListingMedia } from '@/lib/media-download';
import {
  buildListingDetailsLine,
  listingDocToShareFields,
  type ListingShareFields,
} from '@/lib/listing-share-text';
import { getListingPublicPath } from '@/lib/listing-path';
import { siteOrigin } from '@/lib/site-metadata';
import { plainTextExcerpt } from '@/lib/utils';

export type SocialPlatform = 'facebook' | 'twitter' | 'both';

export type SocialPostResult = {
  ok: boolean;
  skipped?: boolean;
  alreadyPosted?: boolean;
  postId?: string;
  url?: string;
  error?: string;
};

export type ListingSocialMedia = {
  photos: string[];
  videos: string[];
};

const FACEBOOK_PHOTO_LIMIT = 10;
const INSTAGRAM_PHOTO_LIMIT = 10;
const INSTAGRAM_CAPTION_LIMIT = 2200;
const TWITTER_PHOTO_LIMIT = 4;
const TWITTER_URL_LENGTH = 23;

export function getSocialPostConfig(): { facebook: boolean; twitter: boolean } {
  return {
    facebook: Boolean(
      process.env.FACEBOOK_PAGE_ID?.trim() && process.env.FACEBOOK_PAGE_ACCESS_TOKEN?.trim()
    ),
    twitter: Boolean(
      process.env.TWITTER_API_KEY?.trim() &&
        process.env.TWITTER_API_SECRET?.trim() &&
        process.env.TWITTER_ACCESS_TOKEN?.trim() &&
        process.env.TWITTER_ACCESS_TOKEN_SECRET?.trim()
    ),
  };
}

export function collectListingSocialMedia(listing: {
  images?: { url?: string; public_id?: string }[] | null;
  videos?: { url?: string; public_id?: string }[] | null;
}): ListingSocialMedia {
  const photos: string[] = [];
  const videos: string[] = [];
  const seen = new Set<string>();

  const push = (url: string | undefined, publicId: string | undefined, treatAsVideo: boolean) => {
    const u = typeof url === 'string' ? url.trim() : '';
    if (!u.startsWith('http') || seen.has(u)) return;
    if (!isDownloadableListingMedia(u, publicId)) return;
    seen.add(u);
    if (treatAsVideo || isVideoUrl(u)) videos.push(u);
    else photos.push(u);
  };

  for (const img of listing.images ?? []) {
    push(img?.url, img?.public_id, Boolean(img?.url && isVideoUrl(img.url)));
  }
  for (const video of listing.videos ?? []) {
    push(video?.url, video?.public_id, true);
  }
  return { photos, videos };
}

export function listingPublicUrl(listing: {
  _id?: string | { toString(): string };
  slug?: string | null;
}): string {
  return `${siteOrigin()}${getListingPublicPath(listing)}`;
}

export function facebookPostUrl(postId: string): string {
  const id = postId.trim();
  if (!id) return SOCIAL_LINKS.FACEBOOK;
  if (id.includes('_')) return `https://www.facebook.com/${id.replace('_', '/posts/')}`;
  const pageId = process.env.FACEBOOK_PAGE_ID?.trim();
  if (pageId) return `https://www.facebook.com/${pageId}/posts/${id}`;
  return `https://www.facebook.com/${id}`;
}

export function instagramPostUrl(permalink?: string | null): string {
  const url = typeof permalink === 'string' ? permalink.trim() : '';
  if (url.startsWith('http')) return url;
  return 'https://www.instagram.com/';
}

export function twitterPostUrl(postId: string): string {
  const id = postId.trim();
  if (!id) return SOCIAL_LINKS.TWITTER;
  return `https://x.com/i/web/status/${id}`;
}

function authorContactLine(fields: ListingShareFields): string {
  const phone = typeof fields.authorPhone === 'string' ? fields.authorPhone.trim() : '';
  return phone ? `Call/WhatsApp: ${phone}` : '';
}

export function buildFacebookCaption(fields: ListingShareFields, listingUrl: string): string {
  const title = fields.title.trim();
  const details = buildListingDetailsLine(fields);
  const excerpt = plainTextExcerpt(fields.description, 420, '');
  const excerptUse =
    excerpt && excerpt.trim().toLowerCase() !== title.toLowerCase() ? excerpt.trim() : '';
  return [
    title,
    details,
    excerptUse,
    authorContactLine(fields),
    `View listing: ${listingUrl}`,
    '#DigitProperties',
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function buildInstagramCaption(fields: ListingShareFields, listingUrl: string): string {
  const caption = buildFacebookCaption(fields, listingUrl);
  if (caption.length <= INSTAGRAM_CAPTION_LIMIT) return caption;
  return `${caption.slice(0, Math.max(0, INSTAGRAM_CAPTION_LIMIT - 1))}…`;
}

export function buildTwitterText(fields: ListingShareFields, listingUrl: string): string {
  const title = fields.title.trim();
  const details = buildListingDetailsLine(fields);
  const phone = authorContactLine(fields);
  const reserved = TWITTER_URL_LENGTH + 1;
  const max = 280 - reserved;
  let head = title;
  if (details) {
    const withDetails = `${title}\n${details}`;
    if (withDetails.length <= max) head = withDetails;
  }
  if (phone) {
    const withPhone = `${head}\n${phone}`;
    const titlePhone = `${title}\n${phone}`;
    if (withPhone.length <= max) head = withPhone;
    else if (titlePhone.length <= max) head = titlePhone;
  }
  if (head.length > max) head = `${head.slice(0, Math.max(0, max - 1))}…`;
  return `${head}\n${listingUrl}`;
}

export function facebookMediaPlan(media: ListingSocialMedia): {
  photos: string[];
  video?: string;
} {
  if (media.photos.length) return { photos: media.photos.slice(0, FACEBOOK_PHOTO_LIMIT) };
  if (media.videos.length) return { photos: [], video: media.videos[0] };
  return { photos: [] };
}

export function instagramMediaPlan(media: ListingSocialMedia): {
  photos: string[];
  video?: string;
} {
  if (media.photos.length) return { photos: media.photos.slice(0, INSTAGRAM_PHOTO_LIMIT) };
  if (media.videos.length) return { photos: [], video: media.videos[0] };
  return { photos: [] };
}

export function twitterMediaPlan(media: ListingSocialMedia): {
  photos: string[];
  video?: string;
} {
  if (media.photos.length) return { photos: media.photos.slice(0, TWITTER_PHOTO_LIMIT) };
  if (media.videos.length) return { photos: [], video: media.videos[0] };
  return { photos: [] };
}

export function listingToShareFields(listing: Parameters<typeof listingDocToShareFields>[0]): ListingShareFields {
  return listingDocToShareFields(listing);
}

/** Replace an imagedelivery.net variant segment with a sized flexible variant. */
function withCfImageVariant(url: string, variant: string): string {
  return url.replace(/(\/[^/?#]+)([?#].*)?$/, (_m, _last, suffix) => `/${variant}${suffix ?? ''}`);
}

function r2PublicHost(): string {
  const base = (process.env.NEXT_PUBLIC_R2_PUBLIC_BASE_URL || '').trim();
  if (!base) return '';
  try {
    return new URL(base).hostname;
  } catch {
    return '';
  }
}

/** R2-hosted image on our domain → /cdn-cgi/image transform (JPEG for social compat). */
function withR2ImageTransform(url: string, opts: string): string {
  const host = r2PublicHost();
  if (!host || !url.includes(host)) return url;
  if (!/\.(jpe?g|png|webp|gif|avif)(\?.*)?$/i.test(url.split('?')[0])) return url;
  try {
    const u = new URL(url);
    const key = u.pathname.replace(/^\/+/, '');
    return `${u.origin}/cdn-cgi/image/${opts},format=jpeg/${key}${u.search}`;
  } catch {
    return url;
  }
}

/** Right-sized JPEG-ish image for Twitter — Cloudflare Images variant, R2 transform, or legacy Cloudinary. */
export function withCloudinaryTwitterImage(url: string): string {
  if (url.includes('imagedelivery.net')) {
    return withCfImageVariant(url, 'w=1600,fit=scale-down');
  }
  if (url.includes(r2PublicHost())) {
    return withR2ImageTransform(url, 'w=1600,fit=scale-down');
  }
  if (!url.includes('res.cloudinary.com') || !url.includes('/image/upload/')) return url;
  if (/\/image\/upload\/[^/]*w_\d+/.test(url)) return url;
  return url.replace('/image/upload/', '/image/upload/w_1600,c_limit,q_auto:good,f_jpg/');
}

/** JPEG within Instagram feed limits; `square` retries when Meta rejects the aspect ratio. */
export function withCloudinaryInstagramImage(url: string, crop: 'limit' | 'square' = 'limit'): string {
  if (url.includes('imagedelivery.net')) {
    return withCfImageVariant(
      url,
      crop === 'square' ? 'w=1080,h=1080,fit=cover' : 'w=1080,h=1350,fit=scale-down'
    );
  }
  if (url.includes(r2PublicHost())) {
    return withR2ImageTransform(
      url,
      crop === 'square' ? 'w=1080,h=1080,fit=cover' : 'w=1080,h=1350,fit=scale-down'
    );
  }
  if (!url.includes('res.cloudinary.com') || !url.includes('/image/upload/')) return url;
  const transform =
    crop === 'square'
      ? 'c_fill,g_auto,ar_1:1,w_1080,q_auto:good,f_jpg'
      : 'c_limit,w_1080,h_1350,q_auto:good,f_jpg';
  if (url.includes(transform)) return url;
  return url.replace('/image/upload/', `/image/upload/${transform}/`);
}

export function withCloudinaryInstagramVideo(url: string): string {
  if (!url.includes('res.cloudinary.com') || !url.includes('/video/upload/')) return url;
  if (url.includes('/video/upload/f_mp4')) return url;
  return url.replace('/video/upload/', '/video/upload/f_mp4,q_auto/');
}
