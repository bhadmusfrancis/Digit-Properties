import { getDefaultListingImageUrl, isDefaultListingImageUrl } from '@/lib/listing-default-image';
import type React from 'react';

const CLOUDINARY_HOST = 'res.cloudinary.com';
const CF_IMAGES_HOST = 'imagedelivery.net';
// Production R2 public domain — hardcoded so media keeps rendering on deploys
// where NEXT_PUBLIC_R2_PUBLIC_BASE_URL has not been configured yet.
const FALLBACK_R2_HOST = 'media.digitproperties.com';

function r2PublicHost(): string {
  const base = (process.env.NEXT_PUBLIC_R2_PUBLIC_BASE_URL || '').trim();
  if (base) {
    try {
      return new URL(base).hostname;
    } catch {
      // fall through to the production host
    }
  }
  return FALLBACK_R2_HOST;
}

/**
 * Sources that should skip Vercel Image Optimization (per Vercel cost guidance):
 * Cloudflare Images / R2 (already optimized CDN), legacy Cloudinary CDN, and
 * local/static assets + SVG placeholders.
 */
export function shouldBypassVercelImageOptimization(src: string): boolean {
  const url = (src || '').trim();
  if (!url) return true;
  if (url.includes(CF_IMAGES_HOST)) return true;
  const r2Host = r2PublicHost();
  if (r2Host && url.includes(r2Host)) return true;
  if (url.includes(CLOUDINARY_HOST)) return true;
  if (url.endsWith('.svg')) return true;
  if (url.startsWith('/') && !url.startsWith('//')) return true;
  if (isDefaultListingImageUrl(url)) return true;
  return false;
}

/**
 * When bypassing Vercel, request a right-sized Cloudinary delivery URL instead of the original upload.
 */
export function withCloudinaryDeliveryWidth(src: string, width: number): string {
  const url = (src || '').trim();
  if (!url.includes(CLOUDINARY_HOST) || !url.includes('/image/upload/')) return url;
  // Transforms must sit directly after /image/upload/ (before optional v123/), not after the version.
  if (/\/image\/upload\/[^/]+,/.test(url)) return url;
  const w = Math.max(1, Math.round(width));
  const transforms = `c_limit,w_${w},q_auto,f_auto`;
  return url.replace(/\/image\/upload\/(v\d+\/)?/, (_, version) => `/image/upload/${transforms}/${version ?? ''}`);
}

const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|avif)(\?.*)?$/i;

/** True when an R2-hosted URL is an image that can run through /cdn-cgi/image. */
function isR2ImageUrl(url: string): boolean {
  if (!r2PublicHost() || !url.includes(r2PublicHost())) return false;
  return IMAGE_EXT_RE.test(url.split('?')[0]);
}

/**
 * Cloudflare Image Transformations URL for an R2-hosted image on our custom
 * domain: https://<domain>/cdn-cgi/image/<options>/<key>. Free plan allows
 * 5,000 unique variants/month; on failure the untransformed URL still serves.
 */
export function withR2ImageDeliveryWidth(src: string, width: number): string {
  if (!isR2ImageUrl(src)) return src;
  const w = Math.max(1, Math.round(width));
  try {
    const u = new URL(src);
    const key = u.pathname.replace(/^\/+/, '');
    return `${u.origin}/cdn-cgi/image/w=${w},fit=scale-down,quality=85,onerror=redirect/${key}${u.search}`;
  } catch {
    return src;
  }
}

/**
 * imagedelivery.net flexible variant for a target width.
 * URL shape: https://imagedelivery.net/<hash>/<image_id>/<variant>
 * Flexible variants accept `w=800,fit=scale-down` in the variant segment.
 */
export function withCfImageDeliveryWidth(src: string, width: number): string {
  const url = (src || '').trim();
  if (!url.includes(CF_IMAGES_HOST)) return url;
  const w = Math.max(1, Math.round(width));
  const variant = `w=${w},fit=scale-down`;
  // Replace the trailing variant segment (…/<id>/<variant>); keep any query string.
  return url.replace(/(\/[^/?#]+)([?#].*)?$/, (_m, _last, suffix) => `/${variant}${suffix ?? ''}`);
}

/**
 * Provider-agnostic: pick a right-sized delivery URL for listing media.
 * Cloudflare Images and legacy Cloudinary support URL transforms; R2 images
 * route through /cdn-cgi/image; R2 videos and anything else pass unchanged.
 */
export function withDeliveryWidth(src: string, width: number): string {
  const url = (src || '').trim();
  if (url.includes(CF_IMAGES_HOST)) return withCfImageDeliveryWidth(url, width);
  if (url.includes(CLOUDINARY_HOST)) return withCloudinaryDeliveryWidth(url, width);
  if (isR2ImageUrl(url)) return withR2ImageDeliveryWidth(url, width);
  return url;
}

/** Props for next/image when showing listing or ad media. */
export function listingImageProps(src: string, deliveryWidth: number) {
  const bypass = shouldBypassVercelImageOptimization(src);
  return {
    src: bypass ? withDeliveryWidth(src, deliveryWidth) : src,
    unoptimized: bypass,
  };
}

/**
 * onError handler for listing images: when the remote asset (Cloudinary/R2/CF)
 * fails to load, swap in the property type's default text-picture SVG instead
 * of leaving a broken image.
 */
export function listingImageErrorFallback(propertyType: string) {
  return (e: React.SyntheticEvent<HTMLImageElement>) => {
    const el = e.currentTarget;
    const fallback = getDefaultListingImageUrl(propertyType);
    if (!el.src.endsWith(fallback)) el.src = fallback;
  };
}
