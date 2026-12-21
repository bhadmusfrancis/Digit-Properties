/**
 * Shared writer: appends captured WhatsApp messages into per-group "live"
 * batch folders that import-whatsapp-chat-batch.ts can consume directly.
 *
 * Folder contract (same as a manual export, pre-built):
 *   <repo>/WhatsApp Chat - LIVE <group>/_chat.txt   raw export-format lines
 *   <repo>/WhatsApp Chat - LIVE <group>/chat.txt    built-format lines:
 *        [d/m/yyyy, h:mm:ss AM/PM] ~ Sender Name ~ (+2348...): body <attached: IMG-...jpg>
 *   <repo>/WhatsApp Chat - LIVE <group>/<media>     files referenced by <attached: ...>
 *
 * Importer call:  cd web && npx tsx scripts/import-whatsapp-chat-batch.ts \
 *                 --source-dir "<folder>" --skip-build
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

export const WA_LIVE_DIR = path.dirname(fileURLToPath(import.meta.url)).replace(/[/\\]lib$/, '');
export const REPO_ROOT = path.resolve(WA_LIVE_DIR, '..');
export const STATE_DIR = path.join(WA_LIVE_DIR, 'state');

const pad = (n) => String(n).padStart(2, '0');

/** WhatsApp export datetime: `29/11/2026, 10:23:45 PM` (12-hour, AM/PM — required by parseWhatsappDate). */
export function fmtWaDate(d) {
  let h = d.getHours();
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}, ${h}:${pad(d.getMinutes())}:${pad(d.getSeconds())} ${ampm}`;
}

/** Folder-safe group label; keeps case (slug is derived by the importer). */
export function liveFolderName(subject) {
  const clean = String(subject || 'GROUP')
    .replace(/[\\/:*?"<>|\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return `WhatsApp Chat - LIVE ${clean || 'GROUP'}`;
}

export function groupFolder(subject) {
  const dir = path.join(REPO_ROOT, liveFolderName(subject));
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return dir;
}

/** A body line starting with [d/m/y, would be mis-split as a new message header. */
function sanitizeBodyLine(line) {
  return line.replace(/^([\s\u200e\u200f]*)\[(?=\d{1,2}\/\d{1,2}\/\d{2,4},)/, '$1(');
}

function cleanName(name) {
  const n = String(name || '').replace(/[~\r\n]+/g, ' ').trim();
  return n || 'WhatsApp User';
}

function cleanPhone(phone) {
  if (!phone) return 'unknown';
  let p = String(phone).replace(/\D/g, '');
  if (!p) return 'unknown';
  if (p.startsWith('0')) p = '234' + p.slice(1); // Nigeria local -> intl
  return '+' + p;
}

const MEDIA_EXT = { '.jpg': 1, '.jpeg': 1, '.png': 1, '.webp': 1, '.mp4': 1, '.webm': 1, '.mov': 1 };
const extFromMime = (mime) => {
  const m = String(mime || '').toLowerCase();
  if (m.includes('jpeg') || m.includes('jpg')) return '.jpg';
  if (m.includes('png')) return '.png';
  if (m.includes('webp')) return '.webp';
  if (m.includes('quicktime')) return '.mov';
  if (m.includes('webm')) return '.webm';
  if (m.includes('mp4') || m.includes('video')) return '.mp4';
  return '.jpg';
};

/** Save a media buffer with a WhatsApp-export-style name. Returns filename or null. */
export function saveMedia(dir, buffer, mime, date, kind = 'IMG') {
  if (!buffer || !buffer.length) return null;
  let ext = extFromMime(mime);
  if (!MEDIA_EXT[ext]) ext = '.jpg';
  const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
  const prefix = kind === 'VID' ? 'VID' : 'IMG';
  for (let i = 0; i < 9999; i++) {
    const fname = `${prefix}-${stamp}-WA${String(1000 + Math.floor(Math.random() * 9000))}${ext}`;
    const fp = path.join(dir, fname);
    if (!existsSync(fp)) {
      writeFileSync(fp, buffer);
      return fname;
    }
  }
  return null;
}

/**
 * Append one message to the group's live folder.
 * attachments: [{ buffer, mime, kind }] — saved first, referenced inline.
 * Returns { dir, mediaFiles }.
 */
export function appendMessage(subject, { senderName, senderPhone, date, body, attachments = [] }) {
  const dir = groupFolder(subject);
  const dt = date instanceof Date ? date : new Date(date);
  const stamp = fmtWaDate(dt);

  const mediaFiles = [];
  for (const a of attachments) {
    const f = saveMedia(dir, a.buffer, a.mime, dt, a.kind);
    if (f) mediaFiles.push(f);
  }

  const attachInline = mediaFiles.map((f) => `<attached: ${f}>`).join(' ');
  const bodyText = String(body || '')
    .split(/\r?\n/)
    .map(sanitizeBodyLine)
    .join('\n')
    .trim();
  const bodyWithMedia = [bodyText, attachInline].filter(Boolean).join('\n') || attachInline || '(empty)';

  const name = cleanName(senderName);
  const phone = cleanPhone(senderPhone);

  appendFileSync(path.join(dir, 'chat.txt'), `[${stamp}] ~ ${name} ~ (${phone}): ${bodyWithMedia}\n`, 'utf8');
  appendFileSync(path.join(dir, '_chat.txt'), `[${stamp}] ${name}: ${bodyWithMedia}\n`, 'utf8');

  return { dir, mediaFiles };
}

/* ---------- per-group dedupe ledger ---------- */

const seenCache = new Map();

function stateFile(key) {
  if (!existsSync(STATE_DIR)) mkdirSync(STATE_DIR, { recursive: true });
  return path.join(STATE_DIR, `${key.replace(/[^a-z0-9]+/gi, '_')}.json`);
}

/** Returns true if this message id was already written for this group. */
export function alreadySeen(groupJid, msgId) {
  if (!msgId) return false;
  const file = stateFile(groupJid);
  let seen = seenCache.get(groupJid);
  if (!seen) {
    seen = new Set(existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).seen || [] : []);
    seenCache.set(groupJid, seen);
  }
  if (seen.has(msgId)) return true;
  seen.add(msgId);
  writeFileSync(file, JSON.stringify({ seen: [...seen].slice(-200000) }), 'utf8');
  return false;
}
