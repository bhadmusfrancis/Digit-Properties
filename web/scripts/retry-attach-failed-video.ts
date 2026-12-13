/**
 * Attach failed/missing chat-import media onto an existing listing (by wa-fp).
 * Uploads ALL attachments on the matched message (and neighbouring same-contact
 * media-only posts), appending — never replaces or trims existing media.
 *
 *   npx tsx scripts/retry-attach-failed-video.ts \
 *     --source-dir "../WhatsApp Chat - MISGRAM NIG LTD11" \
 *     --file "00000072-VIDEO-2026-07-25-08-05-14.mp4"
 *
 *   # Optional: only the named file(s), still appends (no trim)
 *   npx tsx scripts/retry-attach-failed-video.ts \
 *     --source-dir "..." --file "a.mp4" --only-named
 */
import { existsSync, readFileSync } from 'fs';
import path from 'path';

import {
  MEDIA_EXT,
  cleanBodyForParser,
  extractAttachmentFilenames,
  listingFingerprint,
  looksLikeListingFromClean,
  parseMessageMeta,
  splitChatMessages,
  uploadListingMediaToCf,
} from './lib/chat-import-utils';
import { resolveSourceDir } from './lib/chat-import-paths';
import { mongoUriForConnect } from './lib/mongo-uri';

function parseArgs() {
  const argv = process.argv.slice(2);
  let sourceDir = '';
  let file = '';
  let onlyNamed = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--source-dir' && argv[i + 1]) sourceDir = argv[++i];
    else if (a === '--file' && argv[i + 1]) file = argv[++i];
    else if (a === '--only-named') onlyNamed = true;
  }
  if (!sourceDir || !file) {
    console.error('Usage: --source-dir "<folder>" --file "name.mp4" [--only-named]');
    process.exit(1);
  }
  return { sourceDir, file, onlyNamed };
}

type Msg = {
  index: number;
  full: string;
  clean: string;
  senderPhone: string | undefined;
  files: string[];
};

function neighbouringMediaFiles(
  messages: Msg[],
  targetIndex: number,
  parseWhatsAppListingText: (t: string) => unknown
): string[] {
  const target = messages[targetIndex];
  if (!target) return [];
  const phone = target.senderPhone ?? '';
  const extras: string[] = [];
  for (const c of [targetIndex - 1, targetIndex + 1]) {
    const near = messages[c];
    if (!near) continue;
    if ((near.senderPhone ?? '') !== phone) continue;
    if (!near.files.length) continue;
    const probe = near.clean.length > 0 ? parseWhatsAppListingText(near.clean) : null;
    const nearLooksLike = probe
      ? looksLikeListingFromClean(
          near.clean,
          probe as { parsed: { price: number; bedrooms: number; area?: number } }
        )
      : false;
    // Merge media-only / non-listing neighbours into this listing.
    if (!nearLooksLike) extras.push(...near.files);
  }
  return extras;
}

async function main() {
  const { config } = await import('dotenv');
  config({ path: path.resolve(process.cwd(), '.env.local') });

  const { sourceDir: sourceDirArg, file, onlyNamed } = parseArgs();
  const sourceDir = resolveSourceDir(sourceDirArg);
  const sourceChat = path.join(sourceDir, 'chat.txt');

  if (!existsSync(sourceChat)) {
    console.error(`Missing ${sourceChat}`);
    process.exit(1);
  }

  const { parseWhatsAppListingText } = await import('../src/lib/whatsapp-listing-parser');
  const raw = readFileSync(sourceChat, 'utf8');
  const messages: Msg[] = splitChatMessages(raw).map((full, index) => {
    const { body, senderPhone } = parseMessageMeta(full);
    return {
      index,
      full,
      clean: cleanBodyForParser(body),
      senderPhone,
      files: extractAttachmentFilenames(full),
    };
  });

  const targetIndex = messages.findIndex((m) => m.files.includes(file));
  if (targetIndex < 0) {
    console.error(`No chat message references ${file}`);
    process.exit(1);
  }
  const match = messages[targetIndex];

  const filesToUpload = onlyNamed
    ? [file]
    : [...new Set([...match.files, ...neighbouringMediaFiles(messages, targetIndex, parseWhatsAppListingText)])];

  console.log(`Message attachments (+ neighbours): ${filesToUpload.join(', ') || '(none)'}`);

  const fp = listingFingerprint(match.clean, match.senderPhone);
  const fpTag = `wa-fp:${fp}`;
  console.log(`Fingerprint: ${fpTag}`);
  console.log(`Title hint: ${match.clean.slice(0, 80)}`);

  const mongoose = (await import('mongoose')).default;
  const Listing = (await import('../src/models/Listing')).default;


  const mongoUri = mongoUriForConnect(process.env.MONGODB_URI || '');
  if (!mongoUri) {
    console.error('MONGODB_URI missing');
    process.exit(1);
  }
  await mongoose.connect(mongoUri);

  const listing = await Listing.findOne({ tags: fpTag }).lean();
  if (!listing) {
    console.error(`No listing found with tag ${fpTag}`);
    await mongoose.disconnect();
    process.exit(1);
  }

  console.log(`Found listing ${listing._id}: ${String(listing.title).slice(0, 70)}`);
  console.log(
    `Current media: ${(listing.images || []).length} image(s), ${(listing.videos || []).length} video(s)`
  );

  const videos = [...(listing.videos || [])];
  const images = [...(listing.images || [])];
  const tags = (listing.tags || []).filter((t: string) => t !== 'wa-no-media');
  let uploaded = 0;
  let skippedExisting = 0;
  let failed = 0;

  for (const fname of filesToUpload) {
    const ext = path.extname(fname).toLowerCase();
    const kind = MEDIA_EXT[ext];
    if (!kind) continue;
    const localPath = path.join(sourceDir, fname);
    if (!existsSync(localPath)) {
      console.warn(`  missing on disk: ${fname}`);
      failed++;
      continue;
    }
    // Skip if this filename was already attached on a prior retry.
    const mediaTag = `wa-media:${fname}`;
    if (tags.includes(mediaTag) || (listing.tags || []).includes(mediaTag)) {
      console.log(`  skip (already tagged ${mediaTag})`);
      skippedExisting++;
      continue;
    }

    try {
      console.log(`Uploading ${fname} (${kind})…`);
      const up = await uploadListingMediaToCf(localPath, kind);
      const bucket = kind === 'video' ? videos : images;
      if (bucket.some((v) => v.public_id === up.public_id || v.url === up.url)) {
        console.log(`  already on listing: ${fname}`);
        if (!tags.includes(mediaTag)) tags.push(mediaTag);
        skippedExisting++;
        continue;
      }
      bucket.push(up);
      uploaded++;
      if (!tags.includes(mediaTag)) tags.push(mediaTag);
      console.log(`  ok: ${up.public_id}`);
    } catch (e) {
      failed++;
      console.error(`  upload failed ${fname}:`, e);
    }
  }

  // Append/update only — never shrink existing media arrays below what we started with.
  await Listing.updateOne(
    { _id: listing._id },
    { $set: { images, videos, tags } }
  );

  console.log(
    `Updated listing ${listing._id}: ${images.length} image(s), ${videos.length} video(s) (uploaded ${uploaded}, already-present ${skippedExisting}, failed ${failed})`
  );
  await mongoose.disconnect();
}

main().catch(async (e) => {
  console.error(e);
  process.exit(1);
});
