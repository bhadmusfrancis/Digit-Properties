/**
 * Re-attach media that was dropped with media-only sibling chat messages.
 *
 * build_chat.py used to drop attachment-only messages, so the importer's
 * neighbouring-media merge never saw them. This scans every raw _chat.txt,
 * groups consecutive same-sender messages into runs, assigns each media-only
 * message to the nearest listing-looking message in the run, resolves that
 * anchor's wa-fp fingerprint (via the folder's chat.txt, falling back to
 * All_chats.txt), and uploads the missing files onto the existing listing.
 *
 *   npx tsx scripts/repair-chat-media-siblings.ts           # dry-run report
 *   npx tsx scripts/repair-chat-media-siblings.ts --apply    # upload + update
 */
import dns from 'node:dns';
import { existsSync, readFileSync, statSync } from 'fs';
import path from 'path';

import {
  MEDIA_EXT,
  cleanBodyForParser,
  extractAttachmentFilenames,
  hasResolvableMedia,
  listingFingerprint,
  looksLikeListingFromClean,
  normalizeForDedup,
  parseMessageMeta,
  parseWhatsappDate,
  splitChatMessages,
  uploadListingMediaToCf,
} from './lib/chat-import-utils';
import {
  ALL_CHATS_PATH,
  discoverChatExportDirs,
} from './lib/chat-import-paths';
import { mongoUriForConnect } from './lib/mongo-uri';

/** Avoid querySrv ECONNREFUSED on some Windows DNS setups. */
if (process.platform === 'win32') {
  dns.setServers(['8.8.8.8', '1.1.1.1']);
}

const MAX_VIDEO_MB = 40;
const MEDIA_ONLY_MAX_CLEAN = 15;

/** Raw export header: `[9/7/26, 1:08:45 PM] Sender Name: body` (no ~ phone ~). */
const RAW_HEADER_RE = /^[\u200e\u200f\s]*\[([^\]]+)\]\s+([^:~]+?):\s*(.*)$/;

type RawMsg = {
  index: number;
  senderName: string;
  senderPhone?: string;
  body: string;
  clean: string;
  files: string[];
  sentAt: Date | null;
};

function parseRawMessages(raw: string): RawMsg[] {
  return splitChatMessages(raw).map((full, index) => {
    const meta = parseMessageMeta(full);
    if (meta.sentAt || meta.senderPhone || /^\[[^\]]+\]\s+~/.test(full)) {
      return {
        index,
        senderName: meta.senderName,
        senderPhone: meta.senderPhone,
        body: meta.body,
        clean: cleanBodyForParser(meta.body),
        files: extractAttachmentFilenames(meta.body),
        sentAt: meta.sentAt,
      };
    }
    const first = full.split('\n', 1)[0];
    const m = first.match(RAW_HEADER_RE);
    if (!m) {
      const body = full.trim();
      return {
        index,
        senderName: '',
        body,
        clean: cleanBodyForParser(body),
        files: extractAttachmentFilenames(body),
        sentAt: null,
      };
    }
    const body = (m[3] + '\n' + full.split('\n').slice(1).join('\n')).trim();
    return {
      index,
      senderName: m[2].trim(),
      body,
      clean: cleanBodyForParser(body),
      files: extractAttachmentFilenames(body),
      sentAt: parseWhatsappDate(m[1]),
    };
  });
}

function normSender(name: string): string {
  return name.replace(/[\u200e\u200f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
}

async function main() {
  const apply = process.argv.slice(2).includes('--apply');

  const { config } = await import('dotenv');
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (existsSync(envPath)) config({ path: envPath });

  const { parseWhatsAppListingText } = await import('../src/lib/whatsapp-listing-parser');

  const isListingMsg = (m: RawMsg): boolean => {
    if (m.clean.length < 15) return false;
    const probe = parseWhatsAppListingText(m.clean);
    return looksLikeListingFromClean(m.clean, probe);
  };

  // normalized clean body -> {clean, senderPhone} from built chat.txt / All_chats.txt
  const globalPhoneMap = new Map<string, { clean: string; phone?: string }>();
  if (existsSync(ALL_CHATS_PATH)) {
    for (const full of splitChatMessages(readFileSync(ALL_CHATS_PATH, 'utf8'))) {
      const { body, senderPhone } = parseMessageMeta(full);
      const clean = cleanBodyForParser(body);
      if (clean.length >= 15) {
        const key = normalizeForDedup(clean);
        if (!globalPhoneMap.has(key)) globalPhoneMap.set(key, { clean, phone: senderPhone });
      }
    }
  }

  const dirs = discoverChatExportDirs();
  console.log(`Scanning ${dirs.length} export folder(s)…`);

  // fp -> { files, anchorClean, dir }
  const wanted = new Map<string, { files: Set<string>; anchorClean: string; dir: string }>();
  let mediaOnlySeen = 0;
  let mediaOnlyAnchored = 0;

  for (const dir of dirs) {
    const rawPath = path.join(dir, '_chat.txt');
    const rawMsgs = parseRawMessages(readFileSync(rawPath, 'utf8'));

    const localPhoneMap = new Map<string, { clean: string; phone?: string }>();
    const chatPath = path.join(dir, 'chat.txt');
    if (existsSync(chatPath)) {
      for (const full of splitChatMessages(readFileSync(chatPath, 'utf8'))) {
        const { body, senderPhone } = parseMessageMeta(full);
        const clean = cleanBodyForParser(body);
        if (clean.length >= 15) {
          const key = normalizeForDedup(clean);
          if (!localPhoneMap.has(key)) localPhoneMap.set(key, { clean, phone: senderPhone });
        }
      }
    }

    const runs: RawMsg[][] = [];
    let cur: RawMsg[] = [];
    for (const m of rawMsgs) {
      if (cur.length === 0 || normSender(cur[0].senderName) === normSender(m.senderName)) {
        cur.push(m);
      } else {
        runs.push(cur);
        cur = [m];
      }
    }
    if (cur.length) runs.push(cur);

    for (const run of runs) {
      const mediaOnlyIdxs: number[] = [];
      for (let i = 0; i < run.length; i++) {
        const m = run[i];
        if (m.files.length > 0 && m.clean.length < MEDIA_ONLY_MAX_CLEAN) mediaOnlyIdxs.push(i);
      }
      if (mediaOnlyIdxs.length === 0) continue;

      const anchorIdxs: number[] = [];
      for (let i = 0; i < run.length; i++) {
        if (isListingMsg(run[i])) anchorIdxs.push(i);
      }
      if (anchorIdxs.length === 0) continue;

      for (const i of mediaOnlyIdxs) {
        const m = run[i];
        mediaOnlySeen++;

        // Media bursts share the anchor's timestamp, so rank anchors by time
        // distance (index distance when timestamps are missing); on ties prefer
        // the previous anchor — media trails its caption post.
        const t = m.sentAt?.getTime();
        let best: number | null = null;
        let bestDist = Infinity;
        for (const a of anchorIdxs) {
          const ta = run[a].sentAt?.getTime();
          const d = t !== undefined && ta !== undefined ? Math.abs(ta - t) : Math.abs(a - i) * 60_000;
          const better =
            d < bestDist ||
            (d === bestDist && best !== null && a < i && (best > i || a > best));
          if (better || best === null) {
            best = a;
            bestDist = d;
          }
        }
        if (best === null) continue;
        const anchor = run[best];
        mediaOnlyAnchored++;

        const key = normalizeForDedup(anchor.clean);
        const hit = localPhoneMap.get(key) ?? globalPhoneMap.get(key);
        if (!hit) continue;
        const fp = listingFingerprint(hit.clean, hit.phone);
        const entry = wanted.get(fp) ?? { files: new Set<string>(), anchorClean: hit.clean, dir };
        for (const f of m.files) entry.files.add(f);
        wanted.set(fp, entry);
      }
    }
  }

  console.log(
    JSON.stringify({ mediaOnlySeen, mediaOnlyAnchored, anchorsWithExtraMedia: wanted.size }, null, 2)
  );
  if (wanted.size === 0) {
    console.log('Nothing to repair.');
    return;
  }

  const mongoose = (await import('mongoose')).default;
  const Listing = (await import('../src/models/Listing')).default;
  if (!process.env.MONGODB_URI) {
    console.error('MONGODB_URI missing');
    process.exit(1);
  }
  await mongoose.connect(mongoUriForConnect(process.env.MONGODB_URI));

  let listingsFound = 0;
  let listingsUpdated = 0;
  let filesAdded = 0;
  let filesSkipped = 0;
  let filesMissingOnDisk = 0;
  let noListing = 0;

  for (const [fp, info] of wanted) {
    const listing = (await Listing.findOne({ tags: `wa-fp:${fp}` })
      .select('_id title slug images videos tags')
      .lean()
      .exec()) as
      | {
          _id: { toString(): string };
          title?: string;
          slug?: string;
          images?: { url?: string }[];
          videos?: { url?: string }[];
          tags?: string[];
        }
      | null;

    if (!listing) {
      noListing++;
      console.log(`\nno listing for fp ${fp.slice(0, 10)}… "${info.anchorClean.slice(0, 60)}"`);
      continue;
    }
    listingsFound++;

    const existingAtt = new Set(
      (listing.tags ?? [])
        .filter((t) => t.startsWith('wa-att:'))
        .map((t) => t.slice('wa-att:'.length))
    );
    const mediaCount = (listing.images?.length ?? 0) + (listing.videos?.length ?? 0);

    const addImages: { url: string; public_id: string }[] = [];
    const addVideos: { url: string; public_id: string }[] = [];
    const addTags: string[] = [];

    for (const fname of info.files) {
      if (existingAtt.has(fname)) {
        filesSkipped++;
        continue;
      }
      const ext = path.extname(fname).toLowerCase();
      const kind = MEDIA_EXT[ext];
      if (!kind) {
        filesSkipped++;
        continue;
      }
      const localPath = path.join(info.dir, fname);
      if (!existsSync(localPath)) {
        filesMissingOnDisk++;
        console.log(`  missing on disk: ${fname} (${path.basename(info.dir)})`);
        continue;
      }
      if (kind === 'video' && statSync(localPath).size / (1024 * 1024) > MAX_VIDEO_MB) {
        filesSkipped++;
        console.log(`  skip >40MB video: ${fname}`);
        continue;
      }
      if (!apply) {
        filesAdded++;
        addTags.push(`wa-att:${fname}`);
        continue;
      }
      try {
        const up = await uploadListingMediaToCf(localPath, kind);
        if (kind === 'image') addImages.push(up);
        else addVideos.push(up);
        addTags.push(`wa-att:${fname}`);
        filesAdded++;
      } catch (e) {
        filesSkipped++;
        console.error(`  upload failed ${fname}:`, e instanceof Error ? e.message : e);
      }
    }

    const willAdd = apply ? addImages.length + addVideos.length : addTags.length;
    if (willAdd > 0) {
      listingsUpdated++;
      console.log(
        `${apply ? 'UPDATE' : 'WOULD UPDATE'} ${listing.slug} "${(listing.title ?? '').slice(0, 55)}" ` +
          `media ${mediaCount} -> ${mediaCount + willAdd} | files: ${[...info.files].join(', ')}`
      );
    }

    if (apply && willAdd > 0) {
      const update: Record<string, unknown> = {
        $push: {
          ...(addImages.length ? { images: { $each: addImages } } : {}),
          ...(addVideos.length ? { videos: { $each: addVideos } } : {}),
        },
        $addToSet: { tags: { $each: addTags } },
      };
      await Listing.updateOne({ _id: listing._id }, update);
      if (mediaCount === 0) {
        await Listing.updateOne({ _id: listing._id }, { $pull: { tags: 'wa-no-media' } });
      }
    }
  }

  console.log(
    '\n' +
      JSON.stringify(
        {
          apply,
          anchorsWithExtraMedia: wanted.size,
          listingsFound,
          listingsUpdated,
          filesAdded,
          filesSkipped,
          filesMissingOnDisk,
          noListing,
        },
        null,
        2
      )
  );

  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
