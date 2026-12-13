/** Live canonical origin. Apex and www must never both appear in sitemap/canonical tags. */
export const CANONICAL_SITE_ORIGIN = 'https://www.digitproperties.com';

/**
 * Canonical site origin for URLs, Open Graph, and metadataBase (no trailing path).
 * Production always uses www — even if NEXT_PUBLIC_APP_URL is the apex host.
 */
export function siteOrigin(): string {
  const raw = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (raw) {
    try {
      const url = new URL(raw);
      const host = url.hostname.toLowerCase();
      if (host === 'digitproperties.com' || host === 'www.digitproperties.com') {
        return CANONICAL_SITE_ORIGIN;
      }
      return url.origin;
    } catch {
      /* ignore */
    }
  }
  return CANONICAL_SITE_ORIGIN;
}

export function siteMetadataBase(): URL {
  return new URL(siteOrigin());
}
