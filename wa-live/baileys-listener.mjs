/**
 * Live group listener (Baileys / WhatsApp Web multi-device protocol).
 *
 * Usage:
 *   node baileys-listener.mjs                    run listener (QR on first connect)
 *   node baileys-listener.mjs --pair 2348012345678   pair via code instead of QR
 *   node baileys-listener.mjs --list-groups      print joined group JIDs + names, then exit
 *   node baileys-listener.mjs --config <file>    use a different config.json
 *
 * Config (wa-live/config.json):
 *   {
 *     "captureAllGroups": false,                 // true = every group the number is in
 *     "captureDirectMessages": false,            // true = 1:1 DMs -> "WhatsApp Chat - LIVE DM <phone>"
 *     "groups": {
 *       "1203630xxxxxxxx@g.us": { "name": "NIGERIA MARKET" }
 *     }
 *   }
 * DM folders are imported per-sender: the importer maps the sender's phone to a
 * verified User.phone and creates the listing under that account (fallback:
 * the --email author).
 * Names are used for the live folder label; with captureAllGroups the group
 * subject is fetched automatically.
 *
 * Writes into  <repo>/WhatsApp Chat - LIVE <name>/  (chat.txt + _chat.txt + media),
 * consumed by:  node run-import.mjs  (or the importer with --skip-build).
 */
import { spawn } from 'child_process';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import makeWASocket, {
  Browsers,
  DisconnectReason,
  downloadMediaMessage,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  useMultiFileAuthState,
} from 'baileys';
import qrcode from 'qrcode-terminal';
import QRCode from 'qrcode';

import { alreadySeen, appendMessage, REPO_ROOT } from './lib/writer.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const AUTH_DIR = path.join(HERE, 'auth');
const DEFAULT_CONFIG = path.join(HERE, 'config.json');
const SUBJECT_CACHE = path.join(HERE, 'state', 'group-subjects.json');

const args = process.argv.slice(2);
const argVal = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : null;
};
const PAIR_NUMBER = argVal('--pair');
const LIST_GROUPS = args.includes('--list-groups');
const CONFIG_PATH = argVal('--config') || DEFAULT_CONFIG;

function loadConfig() {
  if (!existsSync(CONFIG_PATH)) return { captureAllGroups: false, groups: {} };
  return JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));
}

/* ---------- DM auto-import (separate pipeline from group sweeps) ---------- */

const DM_IMPORT_DEBOUNCE_MS = 90_000; // let photo dumps + caption settle first
const dmImportTimers = new Map();
const dmImportQueue = [];
let dmImportRunning = false;

/** Debounce per-sender-folder imports so a photo dump batches into one run. */
function scheduleDmImport(dir) {
  const name = path.basename(dir);
  clearTimeout(dmImportTimers.get(name));
  dmImportTimers.set(
    name,
    setTimeout(() => {
      dmImportTimers.delete(name);
      dmImportQueue.push(name);
      pumpDmImports();
    }, DM_IMPORT_DEBOUNCE_MS)
  );
}

function pumpDmImports() {
  if (dmImportRunning || !dmImportQueue.length) return;
  const folder = dmImportQueue.shift();
  dmImportRunning = true;
  console.log(`  [auto-import] ${folder}`);
  const child = spawn(
    process.execPath,
    [path.join(HERE, 'run-import.mjs'), '--dm', '--only', folder],
    { cwd: HERE, stdio: 'inherit' }
  );
  const done = () => {
    dmImportRunning = false;
    setImmediate(pumpDmImports);
  };
  child.on('exit', () => {
    processDmResults(folder).finally(done);
  });
  child.on('error', (e) => {
    console.log(`  ! auto-import spawn failed: ${e?.message || e}`);
    done();
  });
}

/* ---------- WhatsApp replies about import outcomes ---------- */

const REPLY_STATE_FILE = path.join(HERE, 'state', 'dm-replies.json');
const REPLY_FRESH_MS = 6 * 3600e3; // only reply about messages sent in the last 6h
let activeSock = null;

function loadReplyState() {
  try {
    return JSON.parse(readFileSync(REPLY_STATE_FILE, 'utf8'));
  } catch {
    return {};
  }
}

function dmReplyText(r) {
  if (r.status === 'created') {
    return `Your listing is live on Digit Properties:\n${r.title || 'Untitled'}${r.url ? `\n${r.url}` : ''}`;
  }
  if (r.status === 'duplicate') {
    return (
      `That listing wasn't uploaded — it matches one already on Digit Properties` +
      `${r.url ? `:\n${r.url}` : '.'}\n` +
      `If you need to change it, edit the original listing instead.`
    );
  }
  if (r.status === 'no_price') {
    return `We couldn't add your listing — it needs a price (e.g. "Price N50m"). Resend the details with a price and it will be added automatically.`;
  }
  return null;
}

/** After a DM auto-import, reply to the sender about each fresh outcome. */
async function processDmResults(folder) {
  const cfg = loadConfig();
  if (cfg.replyToDirectMessages === false) return;
  if (!activeSock) return;
  const m = /^whatsapp chat - live dm (\d+)/i.exec(folder);
  if (!m) return; // "DM unknown"/name-based folders can't be replied to
  const jid = `${m[1]}@s.whatsapp.net`;
  const file = path.join(REPO_ROOT, folder, '_import-results.jsonl');
  if (!existsSync(file)) return;

  const lines = readFileSync(file, 'utf8').split('\n').filter(Boolean);
  const state = loadReplyState();
  const seen = state[folder] || 0;
  state[folder] = lines.length;
  writeFileSync(REPLY_STATE_FILE, JSON.stringify(state, null, 2), 'utf8');

  const cutoff = Date.now() - REPLY_FRESH_MS;
  for (const line of lines.slice(seen)) {
    let r;
    try {
      r = JSON.parse(line);
    } catch {
      continue;
    }
    const sentAt = r.sentAt ? new Date(r.sentAt).getTime() : Date.now();
    if (sentAt < cutoff) continue; // old message on a re-sweep — don't re-reply
    const text = dmReplyText(r);
    if (!text) continue;
    try {
      await activeSock.sendMessage(jid, { text });
      console.log(`  [reply] ${jid}: ${r.status}`);
    } catch (e) {
      console.log(`  ! DM reply failed: ${e?.message || e}`);
    }
  }
}

function loadSubjects() {
  try {
    return JSON.parse(readFileSync(SUBJECT_CACHE, 'utf8'));
  } catch {
    return {};
  }
}
function saveSubjects(s) {
  writeFileSync(SUBJECT_CACHE, JSON.stringify(s, null, 2), 'utf8');
}

/** Pull the sender's phone number out of a message key (group or DM). */
function senderPhoneOf(key, msg) {
  // Baileys v7 exposes participantPn/remoteJidAlt (phone JID) when the visible id is an @lid.
  const candidates = [key.participantPn, key.senderPn, msg?.participant, key.participant, key.remoteJidAlt, key.remoteJid];
  for (const c of candidates) {
    if (!c) continue;
    const s = String(c);
    if (s.endsWith('@lid')) continue;
    const num = s.split('@')[0].replace(/\D/g, '');
    if (num.length >= 7) return num;
  }
  return null;
}

/** Extract text/caption + media descriptors from a WAMessage. */
function extractContent(msg) {
  const m = msg.message || {};
  const out = { body: '', media: [] };
  const unwrap = m.ephemeralMessage?.message || m.viewOnceMessage?.message || m.viewOnceMessageV2?.message || m;
  const doc = unwrap.documentWithCaptionMessage?.message?.documentMessage;

  if (unwrap.conversation) out.body = unwrap.conversation;
  else if (unwrap.extendedTextMessage?.text) out.body = unwrap.extendedTextMessage.text;
  else if (unwrap.imageMessage) {
    out.body = unwrap.imageMessage.caption || '';
    out.media.push({ node: { imageMessage: unwrap.imageMessage }, mime: unwrap.imageMessage.mimetype, kind: 'IMG' });
  } else if (unwrap.videoMessage) {
    out.body = unwrap.videoMessage.caption || '';
    out.media.push({ node: { videoMessage: unwrap.videoMessage }, mime: unwrap.videoMessage.mimetype, kind: 'VID' });
  } else if (doc) {
    out.body = doc.caption || doc.fileName || '';
    if (/image|video/.test(doc.mimetype || '')) {
      out.media.push({ node: { documentMessage: doc }, mime: doc.mimetype, kind: /video/.test(doc.mimetype) ? 'VID' : 'IMG' });
    }
  } else if (unwrap.audioMessage) out.body = '[voice note]';
  else if (unwrap.stickerMessage) out.body = '[sticker]';
  else if (unwrap.locationMessage) {
    const l = unwrap.locationMessage;
    out.body = `[location] ${l.name || ''} https://maps.google.com/?q=${l.degreesLatitude},${l.degreesLongitude}`.trim();
  } else if (unwrap.protocolMessage?.editedMessage) {
    return extractContent({ ...msg, message: unwrap.protocolMessage.editedMessage });
  }
  return out;
}

function buildDownloadNode(msg, media) {
  // downloadMediaMessage needs a full WAMessage; wrap the media node.
  return { ...msg, message: media.node };
}

async function handleMessages(sock, config, subjects, msgs, source) {
  for (const msg of msgs) {
    try {
      const jid = msg.key?.remoteJid;
      if (!jid || msg.key.fromMe) continue;

      const isGroup = jid.endsWith('@g.us');
      const isDm = jid.endsWith('@s.whatsapp.net') || jid.endsWith('@lid');
      if (!isGroup && !isDm) continue;

      const phone = senderPhoneOf(msg.key, msg);

      let subject;
      if (isGroup) {
        const cfg = config.groups?.[jid];
        if (!cfg && !config.captureAllGroups) continue;
        subject = cfg?.name || subjects[jid];
        if (!subject) {
          try {
            subject = (await sock.groupMetadata(jid)).subject;
          } catch {
            subject = jid.split('@')[0];
          }
          subjects[jid] = subject;
          saveSubjects(subjects);
        }
      } else {
        if (!config.captureDirectMessages) continue;
        subject = `DM ${phone || msg.pushName || 'unknown'}`;
      }

      if (alreadySeen(jid, msg.key.id)) continue;

      const { body, media } = extractContent(msg);
      const attachments = [];
      for (const md of media) {
        try {
          const buf = await downloadMediaMessage(
            buildDownloadNode(msg, md),
            'buffer',
            {},
            { logger: undefined, reuploadRequest: sock.updateMediaMessage }
          );
          attachments.push({ buffer: buf, mime: md.mime, kind: md.kind });
        } catch (e) {
          console.log(`  ! media download failed (${md.mime}): ${e?.message || e}`);
        }
      }

      const ts = Number(msg.messageTimestamp || 0) * 1000 || Date.now();
      const name = msg.pushName || phone || 'WhatsApp User';

      const { dir, mediaFiles } = appendMessage(subject, {
        senderName: name,
        senderPhone: phone,
        date: new Date(ts),
        body,
        attachments,
      });
      console.log(
        `  [${source}] ${subject} | ${name} (${phone || '?'}) | ${body ? body.slice(0, 60).replace(/\n/g, ' ') : ''}${mediaFiles.length ? ` +${mediaFiles.length} media` : ''}`
      );
      if (isDm && config.autoImportDirectMessages !== false && source !== 'history') {
        scheduleDmImport(dir);
      }
    } catch (e) {
      console.log(`  ! message error: ${e?.message || e}`);
    }
  }
}

async function start() {
  const config = loadConfig();
  const subjects = loadSubjects();
  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));

  const sock = makeWASocket({
    version,
    auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, undefined) },
    browser: Browsers.macOS('Desktop'), // desktop identity -> deeper history sync
    syncFullHistory: true,
    printQRInTerminal: false,
    markOnlineOnConnect: false, // stay invisible: never appear "online" in groups
    generateHighQualityLinkPreview: false,
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async (u) => {
    const { connection, lastDisconnect, qr } = u;
    if (qr) {
      if (PAIR_NUMBER && !state.creds.registered) {
        try {
          const code = await sock.requestPairingCode(PAIR_NUMBER.replace(/\D/g, ''));
          console.log(`\nPairing code: ${code}\n(WhatsApp > Linked devices > Link with phone number)\n`);
        } catch (e) {
          console.log(`Pairing code failed (${e?.message}); showing QR instead:`);
          qrcode.generate(qr, { small: true });
        }
      } else {
        console.log('\nScan this QR with the DEDICATED WhatsApp number:\n');
        qrcode.generate(qr, { small: true });
        const qrPng = path.join(HERE, 'state', 'qr.png');
        QRCode.toFile(qrPng, qr, { width: 640, margin: 2 })
          .then(() => console.log(`QR also saved to ${qrPng} — open it in an image viewer to scan.`))
          .catch(() => {});
      }
    }
    if (connection === 'open') {
      activeSock = sock;
      console.log('Connected. Listening for group messages… (Ctrl+C to stop)');
      if (LIST_GROUPS) {
        const groups = await sock.groupFetchAllParticipating();
        console.log('\nJoined groups:');
        for (const g of Object.values(groups)) console.log(`  ${g.id}  ${g.subject}`);
        process.exit(0);
      }
    }
    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) {
        console.log('Logged out. Delete wa-live/auth and re-pair.');
        process.exit(1);
      }
      console.log(`Disconnected (code ${code}); reconnecting in 5s…`);
      setTimeout(start, 5000); // covers the normal 515 stream-restart
    }
  });

  // Real-time messages
  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    await handleMessages(sock, config, subjects, messages, type);
  });

  // History sync (first link ~3 days, more with syncFullHistory)
  sock.ev.on('messaging-history.set', async ({ messages, isLatest, progress }) => {
    console.log(`History sync chunk: ${messages.length} msgs (${progress}%)`);
    await handleMessages(sock, config, subjects, messages, 'history');
    if (isLatest) console.log('History sync complete.');
  });

  // Detect removal from groups so we can alert
  sock.ev.on('groups.update', (updates) => {
    for (const u of updates) console.log(`Group update: ${u.id} ${JSON.stringify(u).slice(0, 200)}`);
  });
  sock.ev.on('group-participants.update', ({ id, participants, action }) => {
    if (action === 'remove' && participants.some((p) => p === sock.user?.id || p === sock.user?.lid)) {
      console.log(`!! This number was REMOVED from group ${id} — rejoin needed`);
    }
  });
}

start().catch((e) => {
  console.error('Fatal:', e);
  process.exit(1);
});
