import { NextResponse } from 'next/server';
import { getSession } from '@/lib/get-session';
import { dbConnect } from '@/lib/db';
import { LISTING_STATUS } from '@/lib/constants';
import Listing from '@/models/Listing';
import User from '@/models/User';
import { canViewListingOnSite } from '@/lib/listing-access';
import mongoose from 'mongoose';
import { shapePublicCreatedBy } from '@/lib/verification';
import { LISTING_MARKET_AVAILABLE_FIELD } from '@/lib/listing-proximity-sort';
import { consumeRateLimit } from '@/lib/rate-limit';

const DEFAULT_LIMIT = 12;
const MAX_LIMIT = 24;

/** Per-instance cache for the similar-listings aggregation (full-collection $addFields/$sort). */
const SIMILAR_CACHE_TTL_MS = 5 * 60 * 1000;
const SIMILAR_CACHE_MAX = 2000;
const similarCache = new Map<string, { payload: { listings: SimilarListingItem[]; hasMore: boolean }; exp: number }>();

function similarCacheSet(key: string, payload: { listings: SimilarListingItem[]; hasMore: boolean }) {
  if (similarCache.size >= SIMILAR_CACHE_MAX) {
    const now = Date.now();
    for (const [k, v] of similarCache) {
      if (now >= v.exp) similarCache.delete(k);
    }
    if (similarCache.size >= SIMILAR_CACHE_MAX) similarCache.clear();
  }
  similarCache.set(key, { payload, exp: Date.now() + SIMILAR_CACHE_TTL_MS });
}

type SimilarListingItem = {
  _id: string;
  slug?: string;
  title: string;
  price: number;
  listingType: string;
  rentPeriod?: 'day' | 'month' | 'year';
  propertyType: string;
  location: { address: string; city: string; state: string; suburb?: string };
  bedrooms: number;
  bathrooms: number;
  toilets?: number;
  images: { url: string; public_id?: string }[];
  videos: { url: string; public_id?: string }[];
  isBoosted: boolean;
  soldAt?: string;
  rentedAt?: string;
  createdBy?: { _id: string; firstName?: string; name?: string; role?: string; isVerifiedAccount: boolean };
};

/** GET /api/listings/[id]/similar?skip=0&limit=12 — paginated similar listings (same propertyType, by proximity then date). */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const rl = consumeRateLimit(req, 'listings-similar', { windowMs: 60_000, maxAttempts: 30 });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Too many requests' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfter ?? 60) } }
      );
    }
    const { id } = await params;
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: 'Invalid listing ID' }, { status: 400 });
    }

    const { searchParams } = new URL(req.url);
    const skip = Math.max(0, parseInt(searchParams.get('skip') ?? '0', 10));
    const limit = Math.min(MAX_LIMIT, Math.max(1, parseInt(searchParams.get('limit') ?? String(DEFAULT_LIMIT), 10)));

    await dbConnect();
    void User;

    const session = await getSession(req);
    const current = await Listing.findById(id).select('status createdBy propertyType location').lean();
    if (!current) {
      return NextResponse.json({ error: 'Listing not found' }, { status: 404 });
    }
    if (
      !canViewListingOnSite({
        status: current.status,
        createdBy: current.createdBy,
        session,
      })
    ) {
      return NextResponse.json({ error: 'Listing not found' }, { status: 404 });
    }

    const cacheKey = `${id}:${skip}:${limit}`;
    const cached = similarCache.get(cacheKey);
    if (cached && Date.now() < cached.exp) {
      return NextResponse.json(cached.payload);
    }
    if (cached) similarCache.delete(cacheKey);

    const currentCity = (current.location as { city?: string })?.city ?? '';
    const currentState = (current.location as { state?: string })?.state ?? '';
    const listingIdOid = new mongoose.Types.ObjectId(id);

    const pipeline: mongoose.PipelineStage[] = [
      {
        $match: {
          _id: { $ne: listingIdOid },
          status: LISTING_STATUS.ACTIVE,
          propertyType: current.propertyType ?? '',
        },
      },
      {
        $addFields: {
          ...LISTING_MARKET_AVAILABLE_FIELD,
          hasMediaScore: {
            $cond: {
              if: {
                $or: [
                  {
                    $and: [
                      { $gt: [{ $size: { $ifNull: ['$images', []] } }, 0] },
                      { $ne: [{ $ifNull: ['$images.0.url', ''] }, ''] },
                    ],
                  },
                  {
                    $and: [
                      { $gt: [{ $size: { $ifNull: ['$videos', []] } }, 0] },
                      { $ne: [{ $ifNull: ['$videos.0.url', ''] }, ''] },
                    ],
                  },
                ],
              },
              then: 1,
              else: 0,
            },
          },
          proximityScore: {
            $cond: {
              if: {
                $and: [
                  { $eq: ['$location.city', currentCity] },
                  { $eq: ['$location.state', currentState] },
                ],
              },
              then: 2,
              else: {
                $cond: {
                  if: { $eq: ['$location.state', currentState] },
                  then: 1,
                  else: 0,
                },
              },
            },
          },
        },
      },
      { $sort: { _isMarketAvailable: -1, hasMediaScore: -1, proximityScore: -1, createdAt: -1 } },
      { $skip: skip },
      { $limit: limit + 1 },
      {
        $lookup: {
          from: 'users',
          localField: 'createdBy',
          foreignField: '_id',
          as: 'createdByDoc',
          pipeline: [
            {
              $project: {
                firstName: 1,
                name: 1,
                image: 1,
                role: 1,
                verifiedAt: 1,
                phoneVerifiedAt: 1,
                identityVerifiedAt: 1,
                livenessVerifiedAt: 1,
              },
            },
          ],
        },
      },
    ];

    const docs = await Listing.aggregate(pipeline).exec();
    const hasMore = docs.length > limit;
    const slice = hasMore ? docs.slice(0, limit) : docs;

    const listings: SimilarListingItem[] = slice.map((doc: Record<string, unknown>) => {
      const createdByDoc = Array.isArray(doc.createdByDoc) ? doc.createdByDoc[0] : null;
      const cb = createdByDoc && typeof createdByDoc === 'object' ? createdByDoc : null;
      const loc = doc.location as Record<string, unknown> | undefined;
      const location = loc && typeof loc === 'object'
        ? {
            address: typeof loc.address === 'string' ? loc.address : '',
            city: typeof loc.city === 'string' ? loc.city : '',
            state: typeof loc.state === 'string' ? loc.state : '',
            suburb: typeof loc.suburb === 'string' ? loc.suburb : undefined,
          }
        : { address: '', city: '', state: '' };
      const rawImages = Array.isArray(doc.images) ? doc.images : [];
      const images = rawImages.map((img: unknown) => {
        const o = img && typeof img === 'object' && img !== null ? (img as Record<string, unknown>) : {};
        return {
          url: typeof o.url === 'string' ? o.url : '',
          public_id: o.public_id != null ? String(o.public_id) : undefined,
        };
      });
      const rawVideos = Array.isArray(doc.videos) ? doc.videos : [];
      const videos = rawVideos.map((v: unknown) => {
        const o = v && typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
        return {
          url: typeof o.url === 'string' ? o.url : '',
          public_id: o.public_id != null ? String(o.public_id) : undefined,
          thumbnail: o.thumbnail != null ? String(o.thumbnail) : undefined,
        };
      });
      return {
        _id: String(doc._id),
        slug: typeof doc.slug === 'string' ? doc.slug : undefined,
        title: typeof doc.title === 'string' ? doc.title : '',
        price: typeof doc.price === 'number' ? doc.price : 0,
        listingType: typeof doc.listingType === 'string' ? doc.listingType : 'sale',
        rentPeriod:
          typeof doc.rentPeriod === 'string' && ['day', 'month', 'year'].includes(doc.rentPeriod)
            ? (doc.rentPeriod as 'day' | 'month' | 'year')
            : undefined,
        propertyType: typeof doc.propertyType === 'string' ? doc.propertyType : 'apartment',
        location,
        bedrooms: typeof doc.bedrooms === 'number' ? doc.bedrooms : 0,
        bathrooms: typeof doc.bathrooms === 'number' ? doc.bathrooms : 0,
        toilets: typeof doc.toilets === 'number' ? doc.toilets : undefined,
        images,
        videos,
        isBoosted: doc.boostExpiresAt ? new Date(doc.boostExpiresAt as Date) > new Date() : false,
        soldAt: doc.soldAt ? new Date(doc.soldAt as Date).toISOString() : undefined,
        rentedAt: doc.rentedAt ? new Date(doc.rentedAt as Date).toISOString() : undefined,
        createdBy: cb ? shapePublicCreatedBy(cb) ?? undefined : undefined,
      };
    });

    const payload = { listings, hasMore };
    similarCacheSet(cacheKey, payload);
    return NextResponse.json(payload);
  } catch (e) {
    console.error('[listings/[id]/similar]', e);
    return NextResponse.json({ error: 'Failed to load similar listings' }, { status: 500 });
  }
}
