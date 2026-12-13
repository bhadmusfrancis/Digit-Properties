import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { parsePublicListingPath } from '@/lib/listing-path';
import { parseLocationLandingUrl } from '@/lib/location-seo';
import { resolveLocationLandingRequest } from '@/lib/location-seo-server';
import { resolveListingPublicSegment } from '@/lib/resolve-listing';

/**
 * HTTP 301 Moved Permanently for listing and location URLs whose public path changed.
 * Server Components' permanentRedirect() is 308 and is weaker for Google than 301.
 */
export async function proxy(request: NextRequest) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return NextResponse.next();
  }

  const pathname = request.nextUrl.pathname;
  const locationParsed = parseLocationLandingUrl(pathname);
  if (locationParsed) {
    try {
      const resolved = await resolveLocationLandingRequest(locationParsed.stateSlug, locationParsed.rest);
      if (resolved.type !== 'redirect' || !resolved.to) {
        return NextResponse.next();
      }
      const url = request.nextUrl.clone();
      url.pathname = resolved.to;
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
    const resolved = await resolveListingPublicSegment(parsed.segment);
    if (!resolved.shouldRedirect || !resolved.redirectTo) {
      return NextResponse.next();
    }

    const url = request.nextUrl.clone();
    url.pathname = `${resolved.redirectTo}${parsed.suffix}`;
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
