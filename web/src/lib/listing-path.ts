/** Trimmed slug only — empty when missing (sitemap / canonical must not use ObjectId). */
export function getListingSlugSegment(listing: { slug?: string | null }): string {
  return typeof listing.slug === 'string' ? listing.slug.trim() : '';
}

/** Public listing URL segment (slug preferred, ObjectId fallback for internal links). */
export function getListingPathSegment(listing: { _id?: string | { toString(): string }; slug?: string | null }): string {
  const slug = getListingSlugSegment(listing);
  if (slug) return slug;
  const id = listing._id;
  if (id == null) return '';
  return typeof id === 'string' ? id : id.toString();
}

export function getListingPublicPath(listing: { _id?: string | { toString(): string }; slug?: string | null }): string {
  const segment = getListingPathSegment(listing);
  return segment ? `/listings/${segment}` : '/listings';
}

const LISTING_PATH_RESERVED = new Set(['in', 'new']);

/**
 * Public listing URL pieces used to 301 old slugs / ObjectIds onto the canonical slug
 * without touching location browse pages (`/listings/in/...`) or `/listings/new`.
 */
export function parsePublicListingPath(pathname: string): {
  segment: string;
  suffix: string;
} | null {
  const match = pathname.match(/^\/listings\/([^/]+)(\/.*)?$/);
  if (!match) return null;
  let segment = match[1] ?? '';
  try {
    segment = decodeURIComponent(segment);
  } catch {
    return null;
  }
  if (!segment || LISTING_PATH_RESERVED.has(segment)) return null;
  return { segment, suffix: match[2] ?? '' };
}
