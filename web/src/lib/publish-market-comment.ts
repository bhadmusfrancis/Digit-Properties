import type { IListing } from '@/models/Listing';
import { postCommentOnFacebookPost } from '@/lib/facebook-page-post';
import { postCommentOnInstagramMedia } from '@/lib/instagram-page-post';
import { replyToTweet } from '@/lib/twitter-page-post';
import { listingPublicUrl, type SocialPostResult } from '@/lib/listing-social-post';
import {
  getDefaultListingImageUrl,
  getListingVideoThumbnailUrl,
  isVideoUrl,
} from '@/lib/listing-default-image';
import { siteOrigin } from '@/lib/site-metadata';

export type MarketKind = 'sold' | 'rented';
export type MarketCommentPlatform = 'facebook' | 'instagram' | 'twitter' | 'all';

export type MarketCommentResult = {
  kind: MarketKind;
  facebook?: SocialPostResult;
  instagram?: SocialPostResult;
  twitter?: SocialPostResult;
  /** Platforms the request targeted that actually have a social post. */
  wanted: { facebook: boolean; instagram: boolean; twitter: boolean };
  /** True when the listing was never posted to any platform. */
  noPosts: boolean;
  /** True when every targeted platform already has a market-status comment. */
  alreadyCommented: boolean;
  anyOk: boolean;
  allAttemptedFailed: boolean;
};

type SocialListingDoc = IListing & {
  toObject?: () => Record<string, unknown>;
};

type MediaRef = { url?: string; public_id?: string };

const MARKET_BANNER: Record<MarketKind, { label: string; color: string }> = {
  sold: { label: 'SOLD', color: 'dc2626' },
  rented: { label: 'RENTED', color: '4f46e5' },
};

export function marketKindForListing(listing: { soldAt?: unknown; rentedAt?: unknown }): MarketKind | null {
  if (listing.soldAt) return 'sold';
  if (listing.rentedAt) return 'rented';
  return null;
}

function marketBannerTransform(kind: MarketKind): string {
  const banner = MARKET_BANNER[kind];
  return `l_text:Arial_160_bold_letter_spacing_16:${banner.label},co_rgb:ffffff,b_rgb:${banner.color},bo_24px_solid_rgb:${banner.color},g_center,a_-8`;
}

function fetchWrapped(base: string, transform: string, remoteUrl: string): string {
  return `${base}/image/fetch/w_1200,c_limit/${transform}/f_jpg,q_auto/${encodeURIComponent(remoteUrl)}`;
}

/** SVG banner matching the old Cloudinary l_text overlay (centered band, slight tilt). */
function marketBannerSvg(kind: MarketKind, width: number, height: number): Buffer {
  const banner = MARKET_BANNER[kind];
  const bandH = Math.max(64, Math.round(Math.min(width, height) * 0.2));
  const fontSize = Math.round(bandH * 0.58);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
  <g transform="rotate(-8 ${width / 2} ${height / 2})">
    <rect x="${Math.round(-width * 0.1)}" y="${Math.round(height / 2 - bandH / 2)}" width="${Math.round(
      width * 1.2
    )}" height="${bandH}" fill="#${banner.color}"/>
    <text x="${Math.round(width / 2)}" y="${Math.round(
      height / 2 + fontSize * 0.36
    )}" font-family="Arial, Helvetica, sans-serif" font-size="${fontSize}" font-weight="bold" fill="#ffffff" text-anchor="middle" letter-spacing="${Math.round(
      fontSize * 0.1
    )}">${banner.label}</text>
  </g>
</svg>`;
  return Buffer.from(svg);
}

/**
 * For non-Cloudinary sources (Cloudflare Images, R2 posters, defaults): download,
 * composite the SOLD/RENTED band with sharp, upload the render to CF Images.
 */
async function compositeMarketBannerImage(sourceUrl: string, kind: MarketKind): Promise<string | undefined> {
  try {
    const { uploadCfImage } = await import('@/lib/cf-media');
    const res = await fetch(sourceUrl, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return undefined;
    const input = Buffer.from(await res.arrayBuffer());
    const sharp = (await import('sharp')).default;
    const base = await sharp(input, { failOn: 'none' })
      .rotate()
      .resize({ width: 1200, withoutEnlargement: true })
      .toBuffer();
    const meta = await sharp(base).metadata();
    const w = meta.width ?? 1200;
    const h = meta.height ?? 800;
    const out = await sharp(base)
      .composite([{ input: marketBannerSvg(kind, w, h) }])
      .jpeg({ quality: 85 })
      .toBuffer();
    const up = await uploadCfImage(
      { buffer: out, contentType: 'image/jpeg', fileName: `${kind}-banner.jpg` },
      { folder: 'market-status' }
    );
    return up.url;
  } catch (e) {
    console.warn('[market-status image]', e instanceof Error ? e.message : e);
    return undefined;
  }
}

/**
 * Sold/Rented picture for social comments: the listing's primary photo (or a
 * video frame / the default artwork) with a SOLD or RENTED banner overlaid.
 * Legacy Cloudinary assets keep using URL transforms; everything else is
 * composited with sharp and uploaded to Cloudflare Images.
 */
export async function marketStatusImageUrl(
  listing: {
    images?: MediaRef[] | null;
    videos?: MediaRef[] | null;
    propertyType?: string;
  },
  kind: MarketKind
): Promise<string | undefined> {
  const cloud = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME?.trim() || '';
  const base = cloud ? `https://res.cloudinary.com/${cloud}` : '';
  const banner = marketBannerTransform(kind);

  for (const img of listing.images ?? []) {
    const url = typeof img?.url === 'string' ? img.url.trim() : '';
    const publicId = typeof img?.public_id === 'string' ? img.public_id.trim() : '';
    if (url && isVideoUrl(url)) continue;
    if (base && publicId && (!url || url.includes('res.cloudinary.com'))) {
      return `${base}/image/upload/w_1200,c_limit/${banner}/f_jpg,q_auto/${publicId}`;
    }
    if (base && url.startsWith('http') && url.includes('res.cloudinary.com')) {
      return fetchWrapped(base, banner, url);
    }
    if (url.startsWith('http')) {
      const rendered = await compositeMarketBannerImage(url, kind);
      if (rendered) return rendered;
    }
  }

  for (const video of listing.videos ?? []) {
    const publicId = typeof video?.public_id === 'string' ? video.public_id.trim() : '';
    if (base && publicId && String(video?.url ?? '').includes('res.cloudinary.com')) {
      return `${base}/video/upload/so_0/w_1200,c_limit/${banner}/f_jpg,q_auto/${publicId}`;
    }
    const thumb = getListingVideoThumbnailUrl(video ?? {});
    if (!thumb) continue;
    if (base && thumb.includes('res.cloudinary.com')) {
      return fetchWrapped(base, banner, thumb);
    }
    const rendered = await compositeMarketBannerImage(thumb, kind);
    if (rendered) return rendered;
  }

  const fallback = getDefaultListingImageUrl(listing.propertyType || 'apartment');
  const absolute = fallback.startsWith('http') ? fallback : `${siteOrigin()}${fallback}`;
  if (base) return fetchWrapped(base, banner, absolute);
  return compositeMarketBannerImage(absolute, kind);
}

export function buildMarketCommentText(
  kind: MarketKind,
  listingUrl: string,
  platform: Exclude<MarketCommentPlatform, 'all'>
): string {
  const label = MARKET_BANNER[kind].label;
  if (platform === 'twitter') {
    return `${label} — no longer available.\n${listingUrl}`;
  }
  return `${label} — this property is no longer available.\n\nView listing: ${listingUrl}\n#DigitProperties`;
}

function isFailedAttempt(result: SocialPostResult | undefined, attempted: boolean): boolean {
  if (!attempted) return true;
  if (!result) return true;
  if (result.ok || result.skipped) return false;
  return true;
}

function listingPlain(listing: SocialListingDoc): Record<string, unknown> {
  if (typeof listing.toObject === 'function') return listing.toObject();
  return listing as unknown as Record<string, unknown>;
}

/**
 * Post the Sold/Rented banner + note as a comment (X: reply) on each social
 * post the listing already has. Updates comment ids on the in-memory document;
 * caller is responsible for `save()`.
 */
export async function commentMarketStatusOnSocial(
  listing: SocialListingDoc,
  options?: { platform?: MarketCommentPlatform; force?: boolean }
): Promise<MarketCommentResult> {
  const kind = marketKindForListing(listing);
  if (!kind) throw new Error('Listing is not marked as sold or rented.');

  const force = options?.force === true;
  const platform = options?.platform ?? 'all';

  const fbPostId = typeof listing.facebookPostId === 'string' ? listing.facebookPostId.trim() : '';
  const igPostId = typeof listing.instagramPostId === 'string' ? listing.instagramPostId.trim() : '';
  const twPostId = typeof listing.twitterPostId === 'string' ? listing.twitterPostId.trim() : '';

  const wantFacebook = (platform === 'facebook' || platform === 'all') && Boolean(fbPostId);
  const wantInstagram = (platform === 'instagram' || platform === 'all') && Boolean(igPostId);
  const wantTwitter = (platform === 'twitter' || platform === 'all') && Boolean(twPostId);
  const wanted = { facebook: wantFacebook, instagram: wantInstagram, twitter: wantTwitter };
  const noPosts = !(fbPostId || igPostId || twPostId);

  const fbCommentId =
    typeof listing.facebookMarketCommentId === 'string' ? listing.facebookMarketCommentId.trim() : '';
  const igCommentId =
    typeof listing.instagramMarketCommentId === 'string' ? listing.instagramMarketCommentId.trim() : '';
  const twCommentId =
    typeof listing.twitterMarketCommentId === 'string' ? listing.twitterMarketCommentId.trim() : '';

  const fbDone = Boolean(fbCommentId) && !force;
  const igDone = Boolean(igCommentId) && !force;
  const twDone = Boolean(twCommentId) && !force;
  const alreadyCommented =
    (wantFacebook || wantInstagram || wantTwitter) &&
    (!wantFacebook || fbDone) &&
    (!wantInstagram || igDone) &&
    (!wantTwitter || twDone);

  const result: MarketCommentResult = {
    kind,
    wanted,
    noPosts,
    alreadyCommented,
    anyOk: false,
    allAttemptedFailed: false,
  };

  if (wantFacebook && fbDone) {
    result.facebook = { ok: false, skipped: true, alreadyPosted: true, postId: fbCommentId };
  }
  if (wantInstagram && igDone) {
    result.instagram = {
      ok: false,
      skipped: true,
      alreadyPosted: true,
      postId: igCommentId,
      url: typeof listing.instagramPermalink === 'string' ? listing.instagramPermalink : undefined,
    };
  }
  if (wantTwitter && twDone) {
    result.twitter = {
      ok: false,
      skipped: true,
      alreadyPosted: true,
      postId: twCommentId,
      url: `https://x.com/i/web/status/${twCommentId}`,
    };
  }
  if (alreadyCommented) return result;

  const plain = listingPlain(listing);
  const listingUrl = listingPublicUrl({ _id: listing._id, slug: listing.slug });
  let imageUrl: string | undefined;
  const ensureImage = async () => {
    if (imageUrl === undefined) {
      imageUrl = await marketStatusImageUrl(
        plain as { images?: MediaRef[] | null; videos?: MediaRef[] | null; propertyType?: string },
        kind
      );
    }
    return imageUrl;
  };

  if (wantFacebook && !fbDone) {
    try {
      const message = buildMarketCommentText(kind, listingUrl, 'facebook');
      let comment: { commentId: string };
      try {
        comment = await postCommentOnFacebookPost({
          postId: fbPostId,
          message,
          imageUrl: await ensureImage(),
        });
      } catch (first) {
        if (!imageUrl) throw first;
        comment = await postCommentOnFacebookPost({ postId: fbPostId, message });
      }
      listing.facebookMarketCommentId = comment.commentId;
      result.facebook = { ok: true, postId: comment.commentId };
    } catch (e) {
      result.facebook = {
        ok: false,
        error: e instanceof Error ? e.message : 'Failed to comment on Facebook',
      };
    }
  }

  if (wantInstagram && !igDone) {
    try {
      // Instagram comments are text-only (no media attachments via the API).
      const comment = await postCommentOnInstagramMedia({
        mediaId: igPostId,
        message: buildMarketCommentText(kind, listingUrl, 'instagram'),
      });
      listing.instagramMarketCommentId = comment.commentId;
      result.instagram = { ok: true, postId: comment.commentId };
    } catch (e) {
      result.instagram = {
        ok: false,
        error: e instanceof Error ? e.message : 'Failed to comment on Instagram',
      };
    }
  }

  if (wantTwitter && !twDone) {
    try {
      const photo = await ensureImage();
      const posted = await replyToTweet({
        tweetId: twPostId,
        text: buildMarketCommentText(kind, listingUrl, 'twitter'),
        photos: photo ? [photo] : [],
      });
      listing.twitterMarketCommentId = posted.postId;
      result.twitter = { ok: true, postId: posted.postId, url: posted.url };
    } catch (e) {
      result.twitter = {
        ok: false,
        error: e instanceof Error ? e.message : 'Failed to reply on X',
      };
    }
  }

  const attemptedFacebook = wantFacebook && !fbDone;
  const attemptedInstagram = wantInstagram && !igDone;
  const attemptedTwitter = wantTwitter && !twDone;
  result.anyOk = Boolean(result.facebook?.ok || result.instagram?.ok || result.twitter?.ok);
  result.allAttemptedFailed =
    (attemptedFacebook || attemptedInstagram || attemptedTwitter) &&
    isFailedAttempt(result.facebook, attemptedFacebook) &&
    isFailedAttempt(result.instagram, attemptedInstagram) &&
    isFailedAttempt(result.twitter, attemptedTwitter);

  return result;
}
