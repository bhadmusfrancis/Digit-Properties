import Link from 'next/link';
import type { Metadata } from 'next';
import { canonicalAlternates } from '@/lib/seo/canonical';
import { FeaturedSlot } from '@/components/listings/FeaturedSlot';
import { TrendingListings } from '@/components/listings/TrendingListings';
import { LocationHighlights } from '@/components/listings/LocationHighlights';
import { HomeFeaturedListings, HomeTrendHighlights } from '@/components/home/HomeServerSections';
import { buildLocationLandingPath } from '@/lib/location-seo';
import { LISTING_TYPE } from '@/lib/constants';
import {
  fetchHomeFeaturedListings,
  fetchHomeTrendingListings,
  fetchHomeTrendPosts,
} from '@/lib/homepage-listings-server';
import { FESTIVE_ENABLED } from '@/lib/festive';
import { FestiveSparkles, SnowflakeIcon } from '@/components/festive/decorations';
import { FestiveLights } from '@/components/festive/FestiveLights';

export const metadata: Metadata = {
  ...canonicalAlternates('/'),
};

export default async function HomePage() {
  const [featuredListings, trendingListings, trendPosts] = await Promise.all([
    fetchHomeFeaturedListings(8),
    fetchHomeTrendingListings(8),
    fetchHomeTrendPosts(4),
  ]);

  return (
    <div>
      <section className={`relative overflow-hidden text-white ${FESTIVE_ENABLED ? 'festive-hero' : 'bg-gradient-to-br from-primary-600 to-primary-800'}`}>
        <FestiveSparkles />
        <div className="relative mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          {FESTIVE_ENABLED && (
            <p className="mb-6 inline-flex items-center gap-2 rounded-full border border-amber-200/40 bg-white/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-widest text-amber-200 backdrop-blur-sm sm:text-sm">
              <SnowflakeIcon className="h-4 w-4" />
              Season&apos;s Greetings
              <SnowflakeIcon className="h-4 w-4" />
            </p>
          )}
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl lg:text-6xl">
            Find Your <span className={FESTIVE_ENABLED ? 'festive-gold-text' : undefined}>Dream Property</span> in Nigeria
          </h1>
          <p className={`mt-6 max-w-2xl text-xl ${FESTIVE_ENABLED ? 'text-emerald-50/90' : 'text-primary-100'}`}>
            {FESTIVE_ENABLED
              ? 'This festive season, browse verified apartments, houses, land, and commercial properties for sale and rent across Lagos, Abuja, Port Harcourt, Ibadan, and beyond.'
              : 'Browse verified apartments, houses, land, and commercial properties for sale and rent across Lagos, Abuja, Port Harcourt, Ibadan, and beyond.'}
          </p>
          <div className="mt-10 flex flex-wrap gap-4">
            <Link
              href={buildLocationLandingPath('Lagos', { listingType: LISTING_TYPE.SALE })}
              className={FESTIVE_ENABLED
                ? 'btn bg-amber-400 font-semibold text-emerald-950 shadow-lg shadow-black/25 hover:bg-amber-300'
                : 'btn bg-white text-primary-700 hover:bg-primary-50'}
            >
              Buy Property
            </Link>
            <Link
              href={buildLocationLandingPath('Lagos', { listingType: LISTING_TYPE.RENT })}
              className={`btn border-2 ${FESTIVE_ENABLED ? 'border-white/80 text-white hover:bg-white/10' : 'border-white text-white hover:bg-white/10'}`}
            >
              Rent Property
            </Link>
          </div>
        </div>
        <FestiveLights bulbs={56} className="hidden sm:block" />
        <FestiveLights bulbs={26} className="sm:hidden" />
      </section>

      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-2xl font-bold text-gray-900">
            {FESTIVE_ENABLED && <SnowflakeIcon className="h-5 w-5 text-red-500" />}
            Featured Properties
          </h2>
          <Link href="/listings?featured=1" className="text-primary-600 font-medium hover:underline">
            View all →
          </Link>
        </div>
        <FeaturedSlot />
        <HomeFeaturedListings listings={featuredListings} />
      </section>

      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 border-t border-gray-200">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-2xl font-bold text-gray-900">
            {FESTIVE_ENABLED && <SnowflakeIcon className="h-5 w-5 text-emerald-600" />}
            Trending Properties
          </h2>
          <Link href="/listings" className="text-primary-600 font-medium hover:underline">
            View all →
          </Link>
        </div>
        <TrendingListings initialListings={trendingListings} />
      </section>

      <HomeTrendHighlights posts={trendPosts} />

      <LocationHighlights />

      <section className="border-t border-gray-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <h2 className="text-2xl font-bold text-gray-900">How It Works</h2>
          <div className="mt-8 grid gap-8 sm:grid-cols-3">
            <div>
              <div className={`flex h-12 w-12 items-center justify-center rounded-lg font-bold ${FESTIVE_ENABLED ? 'bg-red-100 text-red-600' : 'bg-primary-100 text-primary-600'}`}>
                1
              </div>
              <h3 className="mt-4 font-semibold text-gray-900">Search</h3>
              <p className="mt-2 text-gray-600">
                Filter by location, price, bedrooms, and property type to find the perfect match.
              </p>
            </div>
            <div>
              <div className={`flex h-12 w-12 items-center justify-center rounded-lg font-bold ${FESTIVE_ENABLED ? 'bg-emerald-100 text-emerald-600' : 'bg-primary-100 text-primary-600'}`}>
                2
              </div>
              <h3 className="mt-4 font-semibold text-gray-900">Connect</h3>
              <p className="mt-2 text-gray-600">
                Sign in with a verified email to call, message on WhatsApp, or chat in-app with the seller or agent.
              </p>
            </div>
            <div>
              <div className={`flex h-12 w-12 items-center justify-center rounded-lg font-bold ${FESTIVE_ENABLED ? 'bg-amber-100 text-amber-600' : 'bg-primary-100 text-primary-600'}`}>
                3
              </div>
              <h3 className="mt-4 font-semibold text-gray-900">Close</h3>
              <p className="mt-2 text-gray-600">
                Work with agents or owners to view properties and close the deal.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
