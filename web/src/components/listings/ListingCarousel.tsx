'use client';

import { useRef, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { formatPrice } from '@/lib/utils';
import { getListingDisplayImage, listingHasVideoMedia } from '@/lib/listing-default-image';
import { listingImageErrorFallback, listingImageProps } from '@/lib/next-image';
import { formatListingTypeLabel, formatPropertyTypesLine } from '@/lib/constants';
import { VerifiedBadge } from '@/components/ui/VerifiedBadge';
import { getListingPublicPath } from '@/lib/listing-path';
import { SponsoredLabel } from '@/components/ui/SponsoredLabel';

const CARD_WIDTH = 280;
const GAP = 16;
const SCROLL_AMOUNT = CARD_WIDTH + GAP;

export interface Listing {
  _id: string;
  slug?: string;
  title: string;
  price: number;
  listingType: string;
  rentPeriod?: 'day' | 'month' | 'year';
  propertyType: string;
  propertyTypes?: string[];
  location: { city?: string; state?: string; suburb?: string };
  bedrooms: number;
  bathrooms: number;
  toilets?: number;
  images?: { url: string }[];
  videos?: { url: string; public_id?: string; thumbnail?: string }[];
  isBoosted?: boolean;
  createdBy?: { name?: string; role?: string; isVerifiedAccount?: boolean };
}

type ListingCarouselProps = {
  listings: Listing[];
  /** Auto-scroll right-to-left every N ms; 0 = off */
  autoScrollIntervalMs?: number;
};

export function ListingCarousel({ listings, autoScrollIntervalMs = 0 }: ListingCarouselProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!autoScrollIntervalMs || !listings?.length || !scrollRef.current) return;
    const el = scrollRef.current;
    const tick = () => {
      const maxScroll = el.scrollWidth - el.clientWidth;
      if (maxScroll <= 0) return;
      const next = el.scrollLeft + SCROLL_AMOUNT;
      if (next >= maxScroll - 2) {
        el.scrollTo({ left: 0, behavior: 'smooth' });
      } else {
        el.scrollBy({ left: SCROLL_AMOUNT, behavior: 'smooth' });
      }
    };
    const id = setInterval(tick, autoScrollIntervalMs);
    return () => clearInterval(id);
  }, [autoScrollIntervalMs, listings?.length]);

  if (!listings?.length) return null;

  return (
    <div
      ref={scrollRef}
      className="mt-6 flex gap-4 overflow-x-auto pb-2 scroll-smooth px-1 snap-x snap-mandatory scrollbar-thin"
    >
      {listings.map((listing) => (
        <Link
          key={listing._id}
          href={getListingPublicPath(listing)}
          className="card group min-w-[280px] max-w-[280px] flex-shrink-0 snap-start transition hover:shadow-md"
        >
          <div className="relative aspect-[4/3] overflow-hidden bg-gray-200">
            <Image
              {...listingImageProps(
                getListingDisplayImage(listing.images, listing.propertyType, listing.videos),
                280
              )}
              alt={listing.title}
              fill
              className="object-cover transition group-hover:scale-105"
              sizes="280px"
              onError={listingImageErrorFallback(listing.propertyType)}
            />
            {listingHasVideoMedia(listing.images, listing.videos) && (
              <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-1 text-xs font-medium text-white">
                <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                  <path d="M8 5v14l11-7z" />
                </svg>
                Video
              </span>
            )}
            {listing.isBoosted && <SponsoredLabel overlay className="absolute left-2 top-2" />}
            <span className="absolute right-2 top-2 rounded bg-white/90 px-2 py-0.5 text-xs font-medium text-gray-800">
              {formatListingTypeLabel(listing.listingType)}
              {listing.listingType === 'rent' && listing.rentPeriod && (
                <span className="ml-1 text-primary-600">• Per {listing.rentPeriod}</span>
              )}
            </span>
          </div>
          <div className="p-4">
            <p className="text-lg font-semibold text-gray-900 line-clamp-2">{listing.title}</p>
            <p className="mt-1 text-primary-600 font-bold">
              {formatPrice(listing.price, listing.listingType === 'rent' ? listing.rentPeriod : undefined)}
            </p>
            <p className="mt-1 text-sm text-gray-500">
              {listing.location?.city}, {listing.location?.state}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <span className="text-sm text-gray-600">{listing.bedrooms} beds</span>
              <span className="text-gray-400">•</span>
              <span className="text-sm text-gray-600">{listing.bathrooms} baths</span>
              {listing.toilets != null && listing.toilets > 0 && (
                <>
                  <span className="text-gray-400">•</span>
                  <span className="text-sm text-gray-600">{listing.toilets} toilets</span>
                </>
              )}
              <span className="text-gray-400">•</span>
              <span className="text-sm text-gray-600">
                {formatPropertyTypesLine(listing.propertyTypes, listing.propertyType)}
              </span>
            </div>
            {(listing.createdBy?.isVerifiedAccount ||
              (listing.createdBy?.role && listing.createdBy.role !== 'guest')) && (
              <div className="mt-2">
                <VerifiedBadge
                  role={listing.createdBy?.role ?? ''}
                  isVerifiedAccount={listing.createdBy?.isVerifiedAccount ?? false}
                  compact
                />
              </div>
            )}
          </div>
        </Link>
      ))}
    </div>
  );
}
