/**
 * Listing description cleanup for display.
 *
 * Humanized WhatsApp-import descriptions are HTML where one paragraph embeds the
 * raw original chat message between rewritten summary paragraphs. The API also
 * returns `originalDescription`, so we drop any block that is substantially the
 * original message — that is the "double description" users see.
 */

const BLOCK_BREAK = /<\/(?:p|div|h[1-6]|li|tr)>|<br\s*\/?>/gi;

function toBlocks(description: string): string[] {
  return description
    .split(BLOCK_BREAK)
    .map((b) => b.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

function words(s: string): Set<string> {
  return new Set(
    s
      .toLowerCase()
      .replace(/[^a-z0-9₦#]+/gi, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 1)
  );
}

/** Fraction of the block's words that appear in the original message's word set. */
function blockIsOriginal(block: string, originalWords: Set<string>): boolean {
  const bw = words(block);
  if (bw.size === 0) return false;
  let hit = 0;
  for (const w of bw) if (originalWords.has(w)) hit += 1;
  return hit / bw.size >= 0.6;
}

/** Strip WhatsApp markup chars (*bold*, _italic_, ~strike~) but keep the text. */
function stripWhatsAppMarkup(s: string): string {
  return s.replace(/[*_~]([^*_~\n]+)[*_~]/g, '$1');
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  naira: '₦',
};

function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&([a-z]+);/gi, (m, name) => NAMED_ENTITIES[name.toLowerCase()] ?? m);
}

export function cleanListingDescription(
  description?: string | null,
  originalDescription?: string | null
): string {
  const raw = (description ?? '').trim();
  if (!raw) return '';

  let blocks: string[];
  if (/<[a-z][\s\S]*>/i.test(raw)) {
    blocks = toBlocks(raw);
  } else {
    // Plain text (WhatsApp imports): keep paragraph structure.
    blocks = raw.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  }

  const originalWords = words(originalDescription ?? '');
  if (originalWords.size > 0) {
    blocks = blocks.filter((b) => !blockIsOriginal(b, originalWords));
  }

  return decodeEntities(stripWhatsAppMarkup(blocks.join('\n\n')))
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
