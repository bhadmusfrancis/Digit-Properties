/**
 * Correct propertyType (and regenerate title/slug/description) for a listing by slug.
 *
 *   npx tsx scripts/set-listing-property-type-by-slug.ts <slug> <propertyType> [--dry-run]
 */

import { existsSync } from 'fs';
import path from 'path';
import { config } from 'dotenv';
import { mongoUriForConnect } from './lib/mongo-uri';
import { PROPERTY_TYPES } from '../src/lib/constants';

function parseArgs() {
  const argv = process.argv.slice(2);
  const positional = argv.filter((a) => !a.startsWith('--'));
  return {
    slug: positional[0] ?? '',
    propertyType: (positional[1] ?? '').trim().toLowerCase(),
    dryRun: argv.includes('--dry-run'),
  };
}

async function main() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (existsSync(envPath)) config({ path: envPath });
  if (!process.env.MONGODB_URI) {
    console.error('MONGODB_URI missing');
    process.exit(1);
  }

  const { slug, propertyType, dryRun } = parseArgs();
  const allowed = PROPERTY_TYPES as readonly string[];
  if (!slug || !allowed.includes(propertyType)) {
    console.error(
      `Usage: npx tsx scripts/set-listing-property-type-by-slug.ts <slug> <${allowed.join('|')}> [--dry-run]`
    );
    process.exit(1);
  }

  const mongoose = (await import('mongoose')).default;
  const Listing = (await import('../src/models/Listing')).default;
  const { buildCanonicalListingTitle } = await import('../src/lib/listing-title');
  const { ensureUniqueListingSlug, withSlugHistoryUpdate } = await import('../src/lib/listing-slug');
  const {
    buildHumanListingDescriptionHtml,
    humanListingDescriptionInputFromDoc,
  } = await import('../src/lib/listing-human-description');
  const { stripHtml } = await import('../src/lib/utils');

  await mongoose.connect(mongoUriForConnect(process.env.MONGODB_URI));

  const listing = await Listing.findOne({
    $or: [{ slug }, { previousSlugs: slug }],
  });
  if (!listing) {
    console.error(`Listing not found for slug: ${slug}`);
    await mongoose.disconnect();
    process.exit(1);
  }

  const loc = listing.location ?? {};
  const existingTypes = Array.isArray(listing.propertyTypes)
    ? listing.propertyTypes.map((t) => String(t).toLowerCase())
    : [];
  const current = String(listing.propertyType ?? '').toLowerCase();
  const propertyTypes = Array.from(
    new Set([propertyType, ...existingTypes.filter((t) => t && t !== current)])
  ).slice(0, 3);

  const newTitle = buildCanonicalListingTitle({
    listingType: String(listing.listingType ?? 'sale'),
    propertyType,
    propertyTypes,
    address: typeof loc.address === 'string' ? loc.address : undefined,
    city: typeof loc.city === 'string' ? loc.city : undefined,
    state: typeof loc.state === 'string' ? loc.state : undefined,
    suburb: typeof loc.suburb === 'string' ? loc.suburb : undefined,
    bedrooms: typeof listing.bedrooms === 'number' ? listing.bedrooms : 0,
    area: typeof listing.area === 'number' ? listing.area : undefined,
  });

  console.log('Before:', {
    _id: String(listing._id),
    slug: listing.slug,
    title: listing.title,
    propertyType: listing.propertyType,
    propertyTypes: listing.propertyTypes,
  });
  console.log('After:', {
    title: newTitle,
    propertyType,
    propertyTypes,
  });

  if (dryRun) {
    console.log('DRY RUN — no write');
    await mongoose.disconnect();
    return;
  }

  const prevSlug = String(listing.slug ?? '').trim();
  const nextSlug = await ensureUniqueListingSlug({
    title: newTitle,
    location: loc,
    excludeId: String(listing._id),
  });

  const $set: Record<string, unknown> = {
    title: newTitle,
    propertyType,
    propertyTypes,
  };
  const updateOp: Record<string, unknown> = { $set };
  withSlugHistoryUpdate(updateOp, prevSlug, nextSlug);

  const original =
    typeof listing.originalDescription === 'string' ? listing.originalDescription.trim() : '';
  const tags = Array.isArray(listing.tags) ? listing.tags.map(String) : [];
  if (original || tags.includes('wa-rewritten')) {
    const sourcePlain = original || stripHtml(String(listing.description ?? '')).trim();
    if (sourcePlain) {
      $set.description = buildHumanListingDescriptionHtml(
        humanListingDescriptionInputFromDoc({
          ...listing.toObject(),
          title: newTitle,
          description: sourcePlain,
          propertyType,
          propertyTypes,
        })
      );
      if (!original) $set.originalDescription = sourcePlain;
    }
  }

  await Listing.updateOne({ _id: listing._id }, updateOp);

  const after = await Listing.findById(listing._id)
    .select('slug title propertyType propertyTypes previousSlugs')
    .lean();
  console.log('Saved:', after);

  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
