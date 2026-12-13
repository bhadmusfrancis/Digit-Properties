import { notFound, permanentRedirect } from 'next/navigation';
import type { Metadata } from 'next';
import { siteOrigin } from '@/lib/site-metadata';
import { JsonLd } from '@/components/seo/JsonLd';
import { buildBreadcrumbJsonLd, buildCollectionPageJsonLd } from '@/lib/seo/structured-data';
import { ListingsPageClient } from '@/app/listings/ListingsPageClient';
import {
  buildLocationLandingPath,
  locationLandingPresetFilters,
  relatedLocationLinks,
} from '@/lib/location-seo';
import { resolveLocationLandingRequest } from '@/lib/location-seo-server';
import { buildLocationLandingEditorialContent } from '@/lib/location-landing-content';

type PageProps = {
  params: Promise<{ stateSlug: string; rest?: string[] }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { stateSlug, rest } = await params;
  const resolved = await resolveLocationLandingRequest(stateSlug, rest);
  if (resolved.type === 'gone') {
    return { robots: { index: false, follow: true } };
  }
  if (resolved.type === 'redirect') {
    permanentRedirect(resolved.to);
  }

  const { landing, path, meta, listingCount } = resolved;
  const canonical = `${siteOrigin()}${path}`;
  const editorial = buildLocationLandingEditorialContent(landing, listingCount);

  return {
    title: meta.title,
    description: editorial.metaDescription,
    alternates: { canonical },
    robots: { index: true, follow: true },
    openGraph: {
      title: `${meta.title} | Digit Properties`,
      description: editorial.metaDescription,
      url: canonical,
      siteName: 'Digit Properties',
      locale: 'en_NG',
    },
    twitter: {
      card: 'summary_large_image',
      title: meta.title,
      description: editorial.metaDescription,
    },
  };
}

export default async function LocationLandingPage({ params }: PageProps) {
  const { stateSlug, rest } = await params;
  const resolved = await resolveLocationLandingRequest(stateSlug, rest);
  if (resolved.type === 'gone') notFound();
  if (resolved.type === 'redirect') permanentRedirect(resolved.to);

  const { landing, path, meta, listingCount } = resolved;
  const editorial = buildLocationLandingEditorialContent(landing, listingCount);
  const presetFilters = locationLandingPresetFilters(landing);
  const related = relatedLocationLinks(landing.state, {
    placeName: landing.placeName,
    city: landing.city,
    suburb: landing.suburb,
    listingType: landing.listingType,
  });

  const hasPlace = Boolean(landing.city || landing.suburb);

  return (
    <>
      <JsonLd
        data={[
          buildBreadcrumbJsonLd([
            { name: 'Home', path: '/' },
            { name: 'Listings', path: '/listings' },
            ...(hasPlace
              ? [
                  { name: landing.state, path: buildLocationLandingPath(landing.state) },
                  { name: landing.placeName, path },
                ]
              : [{ name: meta.place, path }]),
          ]),
          buildCollectionPageJsonLd({
            name: meta.title,
            description: editorial.metaDescription,
            path,
          }),
        ]}
      />
      <ListingsPageClient
        presetFilters={presetFilters}
        pageTitle={meta.title}
        pageDescription={editorial.metaDescription}
        editorialHtml={editorial.html}
        relatedLinks={related}
      />
    </>
  );
}
