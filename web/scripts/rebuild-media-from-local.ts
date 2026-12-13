/**
 * Rebuild listing media from LOCAL WhatsApp chat-export files — recovery path
 * for when Cloudinary assets are unreachable (account disabled → 401).
 *
 * For each listing still pointing at res.cloudinary.com, resolves its source
 * chat export via tags:
 *   chat-source:<dir-slug>  → which export folder
 *   wa-fp:<sha1>            → message fingerprint (both historical algorithms tried)
 *   wa-ts:<YYYYMMDDHHMMSS>  → message timestamp (secondary match)
 *   wa-att:<filename>       → explicit attachment names (newest imports)
 * then re-parses the export's chat text, finds the originating message,
 * collects its media attachments (including same-sender neighbouring
 * media-only messages, mirroring import-chat-listings.ts merge logic),
 * uploads the local files via cf-media, and rewrites images[]/videos[].
 *
 * Listings without any local source stay untouched — they only recover if
 * the Cloudinary account is re-enabled.
 *
 * Usage:
 *   npx tsx scripts/rebuild-media-from-local.ts            # dry run — coverage report
 *   npx tsx scripts/rebuild-media-from-local.ts --apply    # upload + rewrite
 *   npx tsx scripts/rebuild-media-from-local.ts --apply --limit 25
 *   npx tsx scripts/rebuild-media-from-local.ts --dry-run --source world-market
 */
import { existsSync, readFileSync, readdirSync } from 'fs';
import path from 'path';
import { createHash } from 'crypto';
import {
  splitChatMessages,
  parseMessageMeta,
  cleanBodyForParser,
  extractAttachmentFilenames,
  listingFingerprint as fpShared,
  MEDIA_EXT,
} from './lib/chat-import-utils';
import { discoverChatExportDirs, resolveChatExportTextPath, slugFromChatDir } from './lib/chat-import-paths';

function parseArgs() {
  const argv = process.argv.slice(2);
  const limitIdx = argv.indexOf('--limit');
  const srcIdx = argv.indexOf('--source');
  return {
    apply: argv.includes('--apply'),
    limit: limitIdx >= 0 ? Number(argv[limitIdx + 1]) || 0 : 0,
    source: srcIdx >= 0 ? (argv[srcIdx + 1] || '').trim() : '',
  };
}

/** Older fingerprint variant used by import-chat-listings.ts (pre chat-import-utils). */
function fpLegacy(cleanBody: string, senderPhone?: string): string {
  const normalized = cleanBody
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const payload = `${senderPhone ?? 'unknown'}|${normalized}`;
  return createHash('sha1').update(payload).digest('hex');
}

function tsTagToDate(tag: string): Date | null {
  const m = tag.match(/^wa-ts:(\d{14})$/);
  if (!m) return null;
  const s = m[1];
  return new Date(
    Number(s.slice(0, 4)), Number(s.slice(4, 6)) - 1, Number(s.slice(6, 8)),
    Number(s.slice(8, 10)), Number(s.slice(10, 12)), Number(s.slice(12, 14))
  );
}

type ParsedMsg = {
  index: number;
  body: string;
  clean: string;
  senderPhone?: string;
  files: string[];
  sentAt: Date | null;
};

type ExportIndex = {
  dir: string;
  messages: ParsedMsg[];
  mediaMergeMap: Map<number, string[]>;
  fpIndex: Map<string, number>; // fp → message index
  tsIndex: Map<string, number[]>; // ts14 → message indexes
  fileNames: Set<string>; // media files present on disk
};

const exportIndexCache = new Map<string, ExportIndex | null>();
let looksLikeListingFromCleanFn: ((clean: string, parsed: { parsed: { price: number; bedrooms: number; area?: number } }) => boolean) | null = null;
let parseListingTextFn: ((clean: string) => { parsed: { price: number; bedrooms: number; area?: number } }) | null = null;

async function ensureParserFns() {
  if (parseListingTextFn) return;
  const mod = await import('../src/lib/whatsapp-listing-parser');
  parseListingTextFn = mod.parseWhatsAppListingText;
  looksLikeListingFromCleanFn = (clean, parsed) =>
    parsed.parsed.price > 0 ||
    parsed.parsed.bedrooms > 0 ||
    (parsed.parsed.area ?? 0) > 0 ||
    (clean.length >= 40 &&
      /\b(rent|sale|bed|bath|₦|m\b|k\b|sqm|bn\b|jv\b|joint\s+venture)/i.test(clean));
}

/** Parse an export dir's chat text + build fp/ts indexes + media merge map. */
async function buildExportIndex(dir: string): Promise<ExportIndex | null> {
  const cached = exportIndexCache.get(dir);
  if (cached !== undefined) return cached;
  await ensureParserFns();

  const chatPath = resolveChatExportTextPath(dir);
  if (!chatPath) {
    exportIndexCache.set(dir, null);
    return null;
  }
  const raw = readFileSync(chatPath, 'utf8');
  const messages: ParsedMsg[] = splitChatMessages(raw).map((full, index) => {
    const { body, senderPhone, sentAt } = parseMessageMeta(full);
    return {
      index,
      body,
      clean: cleanBodyForParser(body),
      senderPhone,
      files: extractAttachmentFilenames(full),
      sentAt,
    };
  });

  // Mirror import-chat-listings.ts: merge media-only messages into adjacent
  // same-sender listing messages.
  const mediaMergeMap = new Map<number, string[]>();
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    if (!m.files.length) continue;
    const probe = m.clean.length > 0 ? parseListingTextFn!(m.clean) : null;
    const looksLike = probe ? looksLikeListingFromCleanFn!(m.clean, probe) : false;
    if (looksLike) continue;
    for (const c of [i - 1, i + 1]) {
      const near = messages[c];
      if (!near) continue;
      if ((near.senderPhone ?? '') !== (m.senderPhone ?? '')) continue;
      const nearProbe = near.clean.length > 0 ? parseListingTextFn!(near.clean) : null;
      const nearLooksLike = nearProbe ? looksLikeListingFromCleanFn!(near.clean, nearProbe) : false;
      if (!nearLooksLike) continue;
      mediaMergeMap.set(c, [...new Set([...(mediaMergeMap.get(c) ?? []), ...m.files])]);
      break;
    }
  }

  const fpIndex = new Map<string, number>();
  const tsIndex = new Map<string, number[]>();
  for (const m of messages) {
    fpIndex.set(fpShared(m.clean, m.senderPhone), m.index);
    fpIndex.set(fpLegacy(m.clean, m.senderPhone), m.index);
    if (m.sentAt) {
      const pad = (n: number) => String(n).padStart(2, '0');
      const key = `${m.sentAt.getFullYear()}${pad(m.sentAt.getMonth() + 1)}${pad(m.sentAt.getDate())}${pad(m.sentAt.getHours())}${pad(m.sentAt.getMinutes())}${pad(m.sentAt.getSeconds())}`;
      const arr = tsIndex.get(key) ?? [];
      arr.push(m.index);
      tsIndex.set(key, arr);
    }
  }

  const fileNames = new Set(
    readdirSync(dir).filter((f) => MEDIA_EXT[path.extname(f).toLowerCase()])
  );
  const idx: ExportIndex = { dir, messages, mediaMergeMap, fpIndex, tsIndex, fileNames };
  exportIndexCache.set(dir, idx);
  return idx;
}

/** slug → export dir (built lazily from discovered dirs). */
let slugToDir: Map<string, string> | null = null;
function dirForSlug(slug: string): string | null {
  if (!slugToDir) {
    slugToDir = new Map();
    for (const d of discoverChatExportDirs()) slugToDir.set(slugFromChatDir(path.basename(d)), d);
  }
  return slugToDir.get(slug) ?? null;
}

function attachmentsFor(idx: ExportIndex, msgIndex: number): string[] {
  const m = idx.messages[msgIndex];
  return [...new Set([...(m.files ?? []), ...(idx.mediaMergeMap.get(msgIndex) ?? [])])];
}

async function main() {
  const { apply, limit, source } = parseArgs();
  const { config } = await import('dotenv');
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (existsSync(envPath)) config({ path: envPath });

  const { uploadListingMedia } = await import('../src/lib/cf-media');
  const { mongoUriForConnect } = await import('./lib/mongo-uri');

  if (!process.env.MONGODB_URI) {
    console.error('MONGODB_URI missing (set in .env.local)');
    process.exit(1);
  }
  if (apply) {
    // R2 is required (videos always go there; images too in R2-only mode).
    // CF_IMAGES_* are optional — absent → images stored in R2.
    const missing = [
      'CF_ACCOUNT_ID', 'CF_R2_ACCESS_KEY_ID', 'CF_R2_SECRET_ACCESS_KEY',
      'CF_R2_BUCKET', 'NEXT_PUBLIC_R2_PUBLIC_BASE_URL',
    ].filter((k) => !process.env[k]);
    if (missing.length) {
      console.error(`Missing env vars: ${missing.join(', ')}`);
      process.exit(1);
    }
  }

  const mongoose = (await import('mongoose')).default;
  const Listing = (await import('../src/models/Listing')).default;
  await mongoose.connect(mongoUriForConnect(process.env.MONGODB_URI));

  // Load all matching docs upfront — a long-lived server cursor gets reaped
  // (CursorNotFound) when slow video uploads leave it idle too long.
  const docs = await Listing.find({
    $or: [
      { 'images.url': /res\.cloudinary\.com/i },
      { 'videos.url': /res\.cloudinary\.com/i },
    ],
    ...(source ? { tags: `chat-source:${source}` } : {}),
  })
    .select('_id slug title tags images videos agentPhone')
    .sort({ _id: 1 })
    .limit(limit || 0)
    .lean();

  const stats = {
    scanned: 0,
    resolved: 0,
    noSource: 0,
    msgNotFound: 0,
    noFilesOnDisk: 0,
    filesFound: 0,
    filesMissing: 0,
    uploaded: 0,
    updated: 0,
    failed: 0,
  };
  const unresolvedSamples: { id: string; tags: string[] }[] = [];

  for (const doc of docs) {
    stats.scanned++;
    const tags = (doc.tags ?? []) as string[];
    const attNames = tags.filter((t) => t.startsWith('wa-att:')).map((t) => t.slice(7));
    const srcTag = tags.find((t) => t.startsWith('chat-source:'))?.slice('chat-source:'.length);
    const fpTag = tags.find((t) => t.startsWith('wa-fp:'))?.slice('wa-fp:'.length)?.replace(/-\d+$/, '');
    const tsTag = tags.find((t) => t.startsWith('wa-ts:'));
    const tsDate = tsTag ? tsTagToDate(tsTag) : null;

    let dir = srcTag ? dirForSlug(srcTag) : null;
    let idx = dir ? await buildExportIndex(dir) : null;

    // Resolve attachment filenames
    let files: string[] | null = null;
    if (attNames.length && idx) {
      files = attNames;
    } else if (attNames.length) {
      // wa-att without chat-source: search all dirs for the filenames
      for (const d of discoverChatExportDirs()) {
        const names = readdirSync(d).filter((f) => attNames.includes(f));
        if (names.length === attNames.length) {
          dir = d;
          idx = await buildExportIndex(d);
          files = attNames;
          break;
        }
      }
    } else if (idx) {
      // Locate the originating message: fingerprint (either algo), else timestamp + sender phone
      let msgIndex = fpTag ? idx.fpIndex.get(fpTag) : undefined;
      if (msgIndex === undefined && tsDate) {
        const pad = (n: number) => String(n).padStart(2, '0');
        const key = `${tsDate.getFullYear()}${pad(tsDate.getMonth() + 1)}${pad(tsDate.getDate())}${pad(tsDate.getHours())}${pad(tsDate.getMinutes())}${pad(tsDate.getSeconds())}`;
        const candidates = idx.tsIndex.get(key) ?? [];
        const agentPhone = (doc.agentPhone || '').replace(/\D/g, '').slice(-10);
        msgIndex = candidates.find((ci) => {
          const sp = (idx.messages[ci].senderPhone || '').replace(/\D/g, '').slice(-10);
          return !agentPhone || !sp || sp === agentPhone;
        }) ?? candidates[0];
      }
      if (msgIndex !== undefined) files = attachmentsFor(idx, msgIndex);
    }

    if (!idx && !files && fpTag) {
      // wa-fp without chat-source: fingerprint search across every export dir.
      for (const d of discoverChatExportDirs()) {
        const built = await buildExportIndex(d);
        if (!built) continue;
        const mi = built.fpIndex.get(fpTag);
        if (mi !== undefined) {
          dir = d;
          idx = built;
          files = attachmentsFor(built, mi);
          break;
        }
      }
    }

    if (!idx && !files) {
      stats.noSource++;
      if (unresolvedSamples.length < 10) unresolvedSamples.push({ id: String(doc._id), tags });
      continue;
    }
    if (!files) {
      stats.msgNotFound++;
      continue;
    }

    // Map filenames → disk paths
    const mediaDir = idx?.dir ?? dir ?? '';
    const resolvedFiles: { filePath: string; kind: 'image' | 'video'; name: string }[] = [];
    let missing = 0;
    for (const f of files) {
      const p = path.join(mediaDir, f);
      const kind = MEDIA_EXT[path.extname(f).toLowerCase()];
      if (kind && existsSync(p)) resolvedFiles.push({ filePath: p, kind, name: f });
      else missing++;
    }
    stats.filesFound += resolvedFiles.length;
    stats.filesMissing += missing;
    if (!resolvedFiles.length) {
      stats.noFilesOnDisk++;
      continue;
    }
    stats.resolved++;

    if (!apply) continue;

    // Upload + rewrite
    try {
      const newImages: { url: string; public_id: string }[] = [];
      const newVideos: { url: string; public_id: string; thumbnail?: string }[] = [];
      for (const f of resolvedFiles) {
        const buffer = readFileSync(f.filePath);
        const up = await uploadListingMedia({
          buffer,
          fileName: f.name,
          contentType:
            f.kind === 'video'
              ? `video/${path.extname(f.name).slice(1) === 'mov' ? 'quicktime' : path.extname(f.name).slice(1) || 'mp4'}`
              : `image/${path.extname(f.name).slice(1) === 'png' ? 'png' : path.extname(f.name).slice(1) === 'webp' ? 'webp' : 'jpeg'}`,
          kind: f.kind,
        });
        stats.uploaded++;
        if (f.kind === 'video') {
          newVideos.push({ url: up.url, public_id: up.public_id, ...(up.thumbnail ? { thumbnail: up.thumbnail } : {}) });
        } else {
          newImages.push({ url: up.url, public_id: up.public_id });
        }
      }
      await Listing.updateOne({ _id: doc._id }, { $set: { images: newImages, videos: newVideos } });
      stats.updated++;
      const appOrigin = (process.env.NEXT_PUBLIC_APP_URL || 'https://digitproperties.com').replace(/\/+$/, '');
      console.log(`rebuilt ${appOrigin}/listings/${doc.slug ?? doc._id}: ${newImages.length} img, ${newVideos.length} vid`);
    } catch (e) {
      stats.failed++;
      console.error(`  FAIL ${doc.slug ?? doc._id}:`, e instanceof Error ? e.message : e);
    }
  }

  console.log(JSON.stringify({ mode: apply ? 'apply' : 'dry-run', ...stats }, null, 2));
  if (unresolvedSamples.length) console.log('unresolved samples:', JSON.stringify(unresolvedSamples, null, 2));
  if (!apply) console.log('Re-run with --apply to rebuild.');
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
