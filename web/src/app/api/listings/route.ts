import { NextResponse } from 'next/server';
import { Types, type PipelineStage } from 'mongoose';
import { getSession } from '@/lib/get-session';
import { dbConnect } from '@/lib/db';
import Listing, { type IListing } from '@/models/Listing';
import User from '@/models/User';
import { listingSchema, listingQuerySchema, resolveListingPropertyTypes } from '@/lib/validations';
import { LISTING_STATUS, USER_ROLES, SUBSCRIPTION_TIERS, POPULAR_AMENITIES } from '@/lib/constants';
import {
  notifyAdminListingPublish,
  notifyAlertsIfActive,
  resolvePublishStatus,
} from '@/lib/listing-publish-moderation';
import { getSubscriptionLimits } from '@/lib/subscription-limits';
import { extractAmenitiesFromText, mergeUniqueLists, normalizeList } from '@/lib/listing-amenities';
import { findUserListingDuplicate } from '@/lib/listing-dedupe';
import { ensureUniqueListingSlug } from '@/lib/listing-slug';
import { getListingPublicPath } from '@/lib/listing-path';
import { prepareListingFieldsForSeo } from '@/lib/listing-seo-prep';
import { revalidateListingSeoSurfaces } from '@/lib/seo/revalidate-sitemaps';
import {
  buildListingSortStage,
  buildLocationScoreFields,
  compareListingHasMedia,
  compareListingMarketAvailable,
  hasNearLocation,
  LISTING_HAS_MEDIA_FIELD,
  LISTING_MARKET_AVAILABLE_FIELD,
} from '@/lib/listing-proximity-sort';
import {
  buildKeywordFilter,
  buildKeywordScoreFields,
  keywordSupportsAnyFallback,
  LISTING_KEYWORD_SCORE_KEY,
} from '@/lib/listing-keyword-relevance';
import { shapePublicCreatedBy, USER_PUBLIC_BADGE_FIELDS } from '@/lib/verification';
import { omitPublicListingContact } from '@/lib/omit-public-listing-contact';

const CAN_CREATE = [USER_ROLES.ADMIN, USER_ROLES.BOT, USER_ROLES.GUEST, USER_ROLES.VERIFIED_INDIVIDUAL, USER_ROLES.REGISTERED_AGENT, USER_ROLES.REGISTERED_DEVELOPER];

export async function GET(req: Request) {
  try {
    await dbConnect();
    const { searchParams } = new URL(req.url);
    const raw = Object.fromEntries(searchParams.entries());
    const parsed = listingQuerySchema.safeParse(raw);
    const mine = parsed.success ? parsed.data.mine === '1' : searchParams.get('mine') === '1';
    const page = parsed.success ? parsed.data.page : Math.max(1, Math.min(100, parseInt(searchParams.get('page') || '1', 10) || 1));
    const limit = parsed.success ? parsed.data.limit : Math.max(1, Math.min(50, parseInt(searchParams.get('limit') || '12', 10) || 12));
    const listingType = parsed.success ? parsed.data.listingType : searchParams.get('listingType')?.slice(0, 50);
    const propertyType = parsed.success ? parsed.data.propertyType : searchParams.get('propertyType')?.slice(0, 50);
    const rentPeriod = parsed.success ? parsed.data.rentPeriod : searchParams.get('rentPeriod')?.slice(0, 20);
    const state = parsed.success ? parsed.data.state : searchParams.get('state')?.slice(0, 100);
    const city = (parsed.success ? parsed.data.city : searchParams.get('city')?.trim())?.slice(0, 100);
    const suburb = (parsed.success ? parsed.data.suburb : searchParams.get('suburb')?.trim())?.slice(0, 100);
    const minPrice = parsed.success ? parsed.data.minPrice : searchParams.get('minPrice')?.slice(0, 20);
    const maxPrice = parsed.success ? parsed.data.maxPrice : searchParams.get('maxPrice')?.slice(0, 20);
    const bedrooms = parsed.success ? parsed.data.bedrooms : searchParams.get('bedrooms')?.slice(0, 10);
    const tagsRaw = parsed.success ? parsed.data.tags : searchParams.get('tags');
    const tags = normalizeList(tagsRaw?.split(',')).slice(0, 20);
    const q = (parsed.success ? parsed.data.q : searchParams.get('q'))?.trim()?.slice(0, 200);
    const sort = parsed.success ? parsed.data.sort : searchParams.get('sort')?.slice(0, 20);
    const nearSuburb = (parsed.success ? parsed.data.nearSuburb : searchParams.get('nearSuburb'))?.trim()?.slice(0, 100);
    const nearCity = (parsed.success ? parsed.data.nearCity : searchParams.get('nearCity'))?.trim()?.slice(0, 100);
    const nearState = (parsed.success ? parsed.data.nearState : searchParams.get('nearState'))?.trim()?.slice(0, 100);
    const nearLocation = { suburb: nearSuburb, city: nearCity, state: nearState };
    const featured = parsed.success ? parsed.data.featured === '1' : searchParams.get('featured') === '1';
    const highlighted = parsed.success ? parsed.data.highlighted === '1' : searchParams.get('highlighted') === '1';
    const random = parsed.success ? parsed.data.random === '1' : searchParams.get('random') === '1';

    let filter: Record<string, unknown>;
    if (mine) {
      const session = await getSession(req);
      if (!session?.user?.id) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
      // $match inside aggregate() never casts strings — a bare string id would
      // match nothing while countDocuments() (which casts) still sees the rows.
      filter = {
        createdBy: Types.ObjectId.isValid(session.user.id)
          ? new Types.ObjectId(session.user.id)
          : session.user.id,
      };
    } else {
      filter = { status: LISTING_STATUS.ACTIVE };
    }
    if (featured) filter.featured = true;
    if (highlighted) filter.highlighted = true;
    if (listingType) filter.listingType = listingType;
    if (propertyType) filter.propertyType = propertyType;
    if (rentPeriod) filter.rentPeriod = rentPeriod;
    if (state) filter['location.state'] = state;
    if (city) filter['location.city'] = new RegExp(city.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    if (suburb) filter['location.suburb'] = new RegExp(suburb.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    if (minPrice && maxPrice) {
      filter.price = { $gte: parseInt(minPrice, 10), $lte: parseInt(maxPrice, 10) };
    } else if (minPrice) {
      filter.price = { $gte: parseInt(minPrice, 10) };
    } else if (maxPrice) {
      filter.price = { $lte: parseInt(maxPrice, 10) };
    }
    if (bedrooms) filter.bedrooms = { $gte: parseInt(bedrooms, 10) };
    if (tags?.length) filter.tags = { $in: tags };

    const keyword = q?.trim() || '';
    // `filter` stays keyword-free so the widening retry below can rebuild from it.
    const baseFilter = filter;
    const withKeywordFilter = (mode: 'all' | 'any'): Record<string, unknown> => {
      const keywordFilter = keyword ? buildKeywordFilter(keyword, mode) : null;
      if (!keywordFilter) return baseFilter;
      return { ...baseFilter, $and: [...((baseFilter.$and as unknown[]) || []), keywordFilter] };
    };
    filter = withKeywordFilter('all');

    const skip = (page - 1) * limit;
    type ListingRow = Omit<IListing, 'createdBy'> & { createdBy?: IListing['createdBy'] | { firstName?: string; name?: string; image?: string; role?: string } };
    let listings: ListingRow[];
    let total: number;
    const prioritizeSearchResults = (arr: ListingRow[]) =>
      [...arr].sort((a, b) => {
        const marketCmp = compareListingMarketAvailable(a, b);
        if (marketCmp !== 0) return marketCmp;
        // Keyword searches are already relevance-ordered; don't reshuffle by media.
        return keyword ? 0 : compareListingHasMedia(a, b);
      });

    if (featured && random) {
      const all = await Listing.find(filter)
        .sort({ boostExpiresAt: -1, createdAt: -1 })
        .limit(Math.min(50, limit * 3))
        .populate('createdBy', USER_PUBLIC_BADGE_FIELDS)
        .lean();
      const shuffled = [...all].sort(() => Math.random() - 0.5);
      listings = prioritizeSearchResults(shuffled).slice(0, limit);
      total = all.length;
    } else {
      const addFields: Record<string, unknown> = {
        ...LISTING_MARKET_AVAILABLE_FIELD,
        ...LISTING_HAS_MEDIA_FIELD,
        ...buildKeywordScoreFields(keyword),
      };
      if (sort === 'closest' && hasNearLocation(nearLocation)) {
        Object.assign(addFields, buildLocationScoreFields(nearLocation));
      }

      const buildPipeline = (matchFilter: Record<string, unknown>): PipelineStage[] => [
        { $match: matchFilter } as PipelineStage,
        { $addFields: addFields } as PipelineStage,
        buildListingSortStage(sort, {
          hasQuery: Boolean(keyword),
          hasNear: hasNearLocation(nearLocation),
        }),
        { $skip: skip } as PipelineStage,
        { $limit: limit } as PipelineStage,
        {
          $lookup: {
            from: User.collection.name,
            localField: 'createdBy',
            foreignField: '_id',
            as: '_createdByArr',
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
        } as PipelineStage,
        { $addFields: { createdBy: { $arrayElemAt: ['$_createdByArr', 0] } } } as PipelineStage,
        {
          $project: {
            _createdByArr: 0,
            _hasMedia: 0,
            _isMarketAvailable: 0,
            _locScore: 0,
            [LISTING_KEYWORD_SCORE_KEY]: 0,
          },
        } as PipelineStage,
      ];

      const runSearch = async (matchFilter: Record<string, unknown>) => {
        const [rows, count] = await Promise.all([
          Listing.aggregate(buildPipeline(matchFilter)).allowDiskUse(true),
          Listing.countDocuments(matchFilter),
        ]);
        return { rows: rows as ListingRow[], total: count };
      };

      let result = await runSearch(filter);
      // Requiring every word can be too strict; widen to any word rather than
      // show an empty page for a query that does have partial matches.
      if (result.total === 0 && keywordSupportsAnyFallback(keyword)) {
        result = await runSearch(withKeywordFilter('any'));
      }
      listings = result.rows;
      total = result.total;
    }

    return NextResponse.json({
      listings: listings.map((l) => {
        const shaped = shapePublicCreatedBy(l.createdBy);
        const row = {
          ...l,
          createdBy: shaped ?? l.createdBy,
          isBoosted: l.boostExpiresAt && new Date(l.boostExpiresAt) > new Date(),
        };
        return mine ? row : omitPublicListingContact(row as Record<string, unknown>);
      }),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (e) {
    console.error(e);
    const limit = Math.min(50, parseInt(new URL(req.url).searchParams.get('limit') || '12', 10));
    return NextResponse.json({
      listings: [],
      pagination: { page: 1, limit, total: 0, pages: 0 },
    });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id || !(CAN_CREATE as readonly string[]).includes(session.user.role)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const parsed = listingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    await dbConnect();
    const user = await User.findById(session.user.id).lean();
    const tier =
      session.user.role === USER_ROLES.ADMIN
        ? SUBSCRIPTION_TIERS.PREMIUM
        : (user?.subscriptionTier as string) ||
          (session.user.role === USER_ROLES.GUEST ? SUBSCRIPTION_TIERS.GUEST : session.user.role === USER_ROLES.BOT ? 'bot' : SUBSCRIPTION_TIERS.FREE);
    const limits = await getSubscriptionLimits(tier);

    const listingCount = await Listing.countDocuments({
      createdBy: session.user.id,
      status: {
        $in: [
          LISTING_STATUS.DRAFT,
          LISTING_STATUS.ACTIVE,
          LISTING_STATUS.PAUSED,
          LISTING_STATUS.PENDING_APPROVAL,
        ],
      },
    });
    if (listingCount >= limits.maxListings) {
      return NextResponse.json(
        {
          error: `You can have up to ${limits.maxListings} active or draft listings at this time.`,
          code: 'LISTING_LIMIT_REACHED',
        },
        { status: 403 }
      );
    }

    const resolvedPtEarly = resolveListingPropertyTypes(parsed.data);
    if ((resolvedPtEarly?.propertyTypes.length ?? 0) > (limits.maxCategories ?? 1)) {
      return NextResponse.json(
        { error: `You can select up to ${limits.maxCategories} categories. Boost this listing to add more.` },
        { status: 400 }
      );
    }
    const seo = prepareListingFieldsForSeo({
      title: parsed.data.title,
      description: parsed.data.description,
      price: parsed.data.price,
      listingType: parsed.data.listingType,
      rentPeriod: parsed.data.rentPeriod,
      propertyType: resolvedPtEarly?.propertyType ?? parsed.data.propertyType,
      propertyTypes: resolvedPtEarly?.propertyTypes ?? parsed.data.propertyTypes,
      location: parsed.data.location,
      images: parsed.data.images,
      videos: parsed.data.videos,
      tags: parsed.data.tags,
      bedrooms: parsed.data.bedrooms,
      bathrooms: parsed.data.bathrooms,
      toilets: parsed.data.toilets,
      area: parsed.data.area,
      amenities: parsed.data.amenities,
    });
    const { images, videos, description: seoDescription, tags: seoTags, originalDescription } = seo;
    if (images.length > limits.maxImages) {
      return NextResponse.json(
        { error: `You can add up to ${limits.maxImages} images per listing.` },
        { status: 400 }
      );
    }
    if (videos.length > limits.maxVideos) {
      return NextResponse.json(
        { error: `You can add up to ${limits.maxVideos} video(s) per listing.` },
        { status: 400 }
      );
    }

    const duplicateCheck = await findUserListingDuplicate(session.user.id, {
      title: parsed.data.title,
      description: seoDescription,
      location: parsed.data.location,
      mediaPublicIds: [
        ...images.map((i) => i.public_id),
        ...videos.map((v) => v.public_id),
      ],
    });
    if (duplicateCheck) {
      return NextResponse.json(
        { error: duplicateCheck.message, code: duplicateCheck.code },
        { status: 409 }
      );
    }

    const resolvedPt = resolvedPtEarly;
    if (!resolvedPt) {
      return NextResponse.json({ error: 'Select at least one property type' }, { status: 400 });
    }

    const amenitiesFromBody = normalizeList(parsed.data.amenities);
    const amenitiesFromText = extractAmenitiesFromText(
      `${parsed.data.title}\n${seoDescription}\n${seoTags.join(', ')}`,
      POPULAR_AMENITIES
    );
    const amenities = mergeUniqueLists(amenitiesFromBody, amenitiesFromText);
    const tagsMerged = mergeUniqueLists(seoTags, amenities);
    const {
      images: _i,
      videos: _v,
      amenities: _a,
      tags: _t,
      propertyType: _dropPt,
      propertyTypes: _dropPts,
      ...rest
    } = parsed.data;
    const requestedPublish =
      (parsed.data.status || LISTING_STATUS.DRAFT) === LISTING_STATUS.ACTIVE;
    const isAdmin = session.user.role === USER_ROLES.ADMIN;
    const isBot = session.user.role === USER_ROLES.BOT;
    const moderation = await resolvePublishStatus(
      {
        title: parsed.data.title,
        description: seoDescription,
        listingType: parsed.data.listingType,
        propertyType: resolvedPt.propertyType,
        propertyTypes: resolvedPt.propertyTypes,
        price: parsed.data.price,
        rentPeriod: parsed.data.rentPeriod,
        location: parsed.data.location,
        bedrooms: parsed.data.bedrooms,
        bathrooms: parsed.data.bathrooms,
        toilets: parsed.data.toilets,
        tags: tagsMerged,
        amenities,
      },
      { isAdmin, isBot, requestedPublish }
    );
    const finalStatus = requestedPublish ? moderation.status : LISTING_STATUS.DRAFT;

    const listing = await Listing.create({
      ...rest,
      description: seoDescription,
      ...(originalDescription ? { originalDescription } : {}),
      propertyType: resolvedPt.propertyType,
      propertyTypes: resolvedPt.propertyTypes,
      amenities,
      tags: tagsMerged,
      images,
      videos: videos.length > 0 ? videos : [],
      status: finalStatus,
      pendingApprovalReasons:
        finalStatus === LISTING_STATUS.PENDING_APPROVAL
          ? moderation.suspicionReasons.length > 0
            ? moderation.suspicionReasons
            : ['New listing requires admin approval']
          : undefined,
      slug: await ensureUniqueListingSlug({
        title: parsed.data.title,
        location: parsed.data.location,
      }),
      createdBy: session.user.id,
      createdByType: session.user.role === USER_ROLES.ADMIN ? 'admin' : session.user.role === USER_ROLES.BOT ? 'bot' : 'user',
    });

    if (requestedPublish) {
      const creator = await User.findById(session.user.id).lean();
      await notifyAdminListingPublish({
        listingId: String(listing._id),
        listingSlug: listing.slug,
        title: listing.title,
        listingType: listing.listingType,
        price: listing.price,
        createdByName: creator?.name || session.user.name || 'Unknown',
        status: finalStatus,
        suspicionReasons: moderation.suspicionReasons,
      });
    }
    await notifyAlertsIfActive(finalStatus, listing.toObject());

    const publicPath = getListingPublicPath({ _id: listing._id, slug: listing.slug });
    if (finalStatus === LISTING_STATUS.ACTIVE) {
      revalidateListingSeoSurfaces({ publicPath, videoCount: videos.length });
    }

    const doc = listing.toObject ? listing.toObject() : listing;
    const slug = listing.slug;
    return NextResponse.json({
      ...doc,
      images: (doc as { images?: unknown[] }).images ?? images,
      slug,
      publicPath: getListingPublicPath({ _id: listing._id, slug }),
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'Failed to create listing' }, { status: 500 });
  }
}
