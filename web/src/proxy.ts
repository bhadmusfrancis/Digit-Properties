import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { parsePublicListingPath } from '@/lib/listing-path';
import { parseLocationLandingUrl } from '@/lib/location-seo';
import { resolveLocationLandingRequest } from '@/lib/location-seo-server';
import { resolveListingPublicSegment } from '@/lib/resolve-listing';
import { gateDocumentRequest } from '@/lib/traffic-gate';

/**
 * HTTP 301 Moved Permanently for listing and location URLs whose public path changed.
 * Server Components' permanentRedirect() is 308 and is weaker for Google than 301.
 */

type RedirectDecision = { shouldRedirect: boolean; redirectTo?: string };
const RESOLVE_CACHE_TTL_MS = 2 * 60 * 1000;
const RESOLVE_CACHE_MAX = 5000;
const resolveCache = new Map<string, { value: RedirectDecision; exp: number }>();

function cachedResolve(key: string, value: RedirectDecision): void {
  if (resolveCache.size >= RESOLVE_CACHE_MAX) {
    const now = Date.now();
    for (const [k, v] of resolveCache) {
      if (now >= v.exp) resolveCache.delete(k);
    }
    if (resolveCache.size >= RESOLVE_CACHE_MAX) resolveCache.clear();
  }
  resolveCache.set(key, { value, exp: Date.now() + RESOLVE_CACHE_TTL_MS });
}

function readResolve(key: string): RedirectDecision | undefined {
  const hit = resolveCache.get(key);
  if (hit && Date.now() < hit.exp) return hit.value;
  if (hit) resolveCache.delete(key);
  return undefined;
}

export async function proxy(request: NextRequest) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return NextResponse.next();
  }

  // Bot/abuse gate: blocks scraper UAs and issues a cookie challenge to clients
  // with no gate cookie — before any Mongo work below.
  const gated = gateDocumentRequest(request);
  if (gated) return gated;

  const pathname = request.nextUrl.pathname;
  const locationParsed = parseLocationLandingUrl(pathname);
  if (locationParsed) {
    try {
      const cacheKey = `loc:${locationParsed.stateSlug}:${locationParsed.rest.join('/')}`;
      let decision = readResolve(cacheKey);
      if (!decision) {
        const resolved = await resolveLocationLandingRequest(locationParsed.stateSlug, locationParsed.rest);
        decision =
          resolved.type === 'redirect' && resolved.to
            ? { shouldRedirect: true, redirectTo: resolved.to }
            : { shouldRedirect: false };
        cachedResolve(cacheKey, decision);
      }
      if (!decision.shouldRedirect || !decision.redirectTo) {
        return NextResponse.next();
      }
      const url = request.nextUrl.clone();
      url.pathname = decision.redirectTo;
      url.search = '';
      const response = NextResponse.redirect(url, 301);
      response.headers.set('Cache-Control', 'public, max-age=86400');
      return response;
    } catch (err) {
      console.error('[proxy location 301]', err);
      return NextResponse.next();
    }
  }

  const parsed = parsePublicListingPath(pathname);
  if (!parsed) return NextResponse.next();

  try {
    const cacheKey = `lst:${parsed.segment}`;
    let decision = readResolve(cacheKey);
    if (!decision) {
      const resolved = await resolveListingPublicSegment(parsed.segment);
      decision = { shouldRedirect: resolved.shouldRedirect, redirectTo: resolved.redirectTo };
      cachedResolve(cacheKey, decision);
    }
    if (!decision.shouldRedirect || !decision.redirectTo) {
      return NextResponse.next();
    }

    const url = request.nextUrl.clone();
    url.pathname = `${decision.redirectTo}${parsed.suffix}`;
    const response = NextResponse.redirect(url, 301);
    response.headers.set('Cache-Control', 'public, max-age=86400');
    return response;
  } catch (err) {
    console.error('[proxy listing 301]', err);
    return NextResponse.next();
  }
}

export const config = {
  matcher: [
    '/listings/:segment',
    '/listings/:segment/edit',
    '/listings/:segment/video/:index',
    '/listings/in/:path*',
  ],
};
