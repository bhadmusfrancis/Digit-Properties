/**
 * Resolve Nigerian city/state (and optional suburb) from free text using the
 * in-repo {@link NIGERIA_STATE_CITY_SUBURBS} gazetteer (states → cities → suburbs).
 *
 * Used for WhatsApp/import parsing and for backfills when structured location was wrong.
 */
import { NIGERIAN_STATES } from '@/lib/constants';
import { NIGERIA_STATE_CITY_SUBURBS } from '@/lib/nigeria-locations';

const MIN_SINGLE_WORD_PHRASE = 4;

/**
 * Multi-word gazetteer labels that appear in generic listing copy nationwide
 * (e.g. "federal housing estate", "owode housing estate") and must not drive place resolution.
 */
const GENERIC_MULTIWORD_PHRASES = new Set([
  'housing estate',
  'state housing',
  'federal housing',
  'new town',
  'old town',
  'town hall',
]);

/** Tokens that appear in many states and cause false positives as single-word matches. */
const AMBIGUOUS_SINGLE_WORDS = new Set([
  'gra',
  'cbd',
  'town',
  'road',
  'estate',
  'north',
  'south',
  'east',
  'west',
  'phase',
  'area',
  'layout',
  'market',
  'village',
  'municipal',
  'division',
  'housing',
  'park',
  'hill',
  'camp',
  'gate',
  'station',
  'junction',
  'bridge',
  'port',
  'main',
  'line',
  'bank',
  'level',
  'zone',
  'field',
  'view',
  'city',
  'island',
  'land',
  'point',
  'site',
  'works',
  'office',
  'close',
  'drive',
  'avenue',
  'street',
]);

/** Chat / STT typos → fragment that appears in the gazetteer (substring replace in lowercased text). */
export const NIGERIA_PLACE_CHAT_TYPOS: Record<string, string> = {
  jayi: 'jahi',
  jaiye: 'jahi',
  jhai: 'jahi',
  // Extremely common chat misspelling of Gwarinpa (Abuja)
  gwarimpa: 'gwarinpa',
};

export type ResolvedNigeriaPlace = {
  state: string;
  city: string;
  suburb?: string;
  matchedPhrase: string;
  confidence: 'high' | 'medium' | 'low';
};

type IndexedPlace = {
  phrase: string;
  phraseLower: string;
  city: string;
  state: string;
  len: number;
};

function shouldIndexPhrase(phraseLower: string): boolean {
  const words = phraseLower.split(/\s+/).filter(Boolean);
  if (words.length === 0) return false;
  if (GENERIC_MULTIWORD_PHRASES.has(phraseLower)) return false;
  if (words.length === 1) {
    const w = words[0];
    if (w.length < MIN_SINGLE_WORD_PHRASE) return false;
    if (AMBIGUOUS_SINGLE_WORDS.has(w)) return false;
  }
  return true;
}

function escapePhraseForBoundary(phraseLower: string): string {
  return phraseLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
}

/** Word-boundary match; avoids hits like `vi` inside `available`. */
export function phraseInTextBoundary(fullLower: string, phraseLower: string): boolean {
  const compact = escapePhraseForBoundary(phraseLower);
  if (!compact) return false;
  return new RegExp(`\\b${compact}\\b`, 'i').test(fullLower);
}

function normalizeForTypoReplace(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

function applyTypoCorrections(textLower: string): string {
  let t = textLower;
  for (const [typo, fix] of Object.entries(NIGERIA_PLACE_CHAT_TYPOS)) {
    const esc = escapePhraseForBoundary(typo);
    // "gwarimpa1" → "gwarinpa 1" so word-boundary suburb match still works
    t = t.replace(new RegExp(`\\b${esc}(?=\\d)`, 'gi'), `${fix} `);
    t = t.replace(new RegExp(`\\b${esc}\\b`, 'gi'), fix);
  }
  return t;
}

function buildSortedIndex(): IndexedPlace[] {
  const rows: IndexedPlace[] = [];
  const seen = new Set<string>();

  for (const [state, cities] of Object.entries(NIGERIA_STATE_CITY_SUBURBS)) {
    for (const [city, suburbs] of Object.entries(cities)) {
      const add = (phrase: string, opts?: { isCity?: boolean }) => {
        const trimmed = phrase.trim();
        if (!trimmed) return;
        const phraseLower = trimmed.toLowerCase();
        if (!opts?.isCity && !shouldIndexPhrase(phraseLower)) return;
        if (opts?.isCity) {
          const w = phraseLower.split(/\s+/).filter(Boolean);
          if (w.length === 1 && AMBIGUOUS_SINGLE_WORDS.has(w[0]!)) return;
        }
        const key = `${phraseLower}\0${city}\0${state}`;
        if (seen.has(key)) return;
        seen.add(key);
        rows.push({
          phrase: trimmed,
          phraseLower,
          city,
          state,
          len: phraseLower.length,
        });
      };

      add(city, { isCity: true });
      for (const suburb of suburbs) add(suburb);
    }
  }

  rows.sort((a, b) => b.len - a.len || a.phraseLower.localeCompare(b.phraseLower));
  return rows;
}

let cachedRows: IndexedPlace[] | null = null;
let cachedByPhrase: Map<string, IndexedPlace[]> | null = null;
let cachedUniqueCityState: Map<string, string> | null = null;

function getIndex(): { rows: IndexedPlace[]; byPhrase: Map<string, IndexedPlace[]> } {
  if (cachedRows && cachedByPhrase) return { rows: cachedRows, byPhrase: cachedByPhrase };
  const rows = buildSortedIndex();
  const byPhrase = new Map<string, IndexedPlace[]>();
  for (const r of rows) {
    const list = byPhrase.get(r.phraseLower) ?? [];
    list.push(r);
    byPhrase.set(r.phraseLower, list);
  }
  cachedRows = rows;
  cachedByPhrase = byPhrase;
  return { rows, byPhrase };
}

/** Exposed for tests / diagnostics. */
export function getNigeriaGazetteerPlaceCount(): number {
  return getIndex().rows.length;
}

/**
 * Detect all Nigerian states / FCT explicitly mentioned in text (longest names first).
 */
export function detectAllNigerianStatesInText(textLower: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const sortedStates = [...NIGERIAN_STATES].sort((a, b) => b.length - a.length);
  for (const s of sortedStates) {
    const esc = s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s/g, '\\s*');
    if (new RegExp(`\\b${esc}\\b`, 'i').test(textLower) && !seen.has(s)) {
      seen.add(s);
      found.push(s);
    }
  }

  if (/\b(fct|f\.c\.t\.?|federal\s+capital\s+territory|fcda)\b/i.test(textLower) && !seen.has('FCT')) {
    found.push('FCT');
  }
  if (/\babuja\b/i.test(textLower) && !seen.has('FCT')) {
    found.push('FCT');
  }
  if (/\b(port\s*har(?:c)?ourt|pitakwa)\b/i.test(textLower) && !seen.has('Rivers')) {
    found.push('Rivers');
  }

  return found;
}

/**
 * Detect a Nigerian state / FCT from explicit mentions (longest state name first).
 */
export function detectNigerianStateInText(textLower: string): string | undefined {
  return detectAllNigerianStatesInText(textLower)[0];
}

const STREET_SUFFIX = 'street|st\\.?|road|rd\\.?|close|crescent|avenue|ave\\.?|lane|drive|way|expressway';

function phraseIsAlreadyARoadName(phraseLower: string): boolean {
  return new RegExp(`(?:${STREET_SUFFIX})$`, 'i').test(phraseLower);
}

/** "Ibadan Close" / "Lalupon Street" — the gazetteer hit is a street name, not the place. */
function phraseFollowedByStreetSuffix(textLower: string, phraseLower: string): boolean {
  if (phraseIsAlreadyARoadName(phraseLower)) return false;
  const compact = escapePhraseForBoundary(phraseLower);
  if (!compact) return false;
  return new RegExp(`\\b${compact}\\s+(?:${STREET_SUFFIX})\\b`, 'i').test(textLower);
}

/** "Lagos-Ibadan Expressway" / "Ibadan - Ilorin Expressway" should not count as those cities. */
function stripExpresswayNames(textLower: string): string {
  return textLower.replace(
    /\b[\w.]{2,20}\s*[-–—]\s*[\w.]{2,20}\s+express(?:way)?\b/gi,
    ' '
  );
}

function uniqueCityStateMap(): Map<string, string> {
  if (cachedUniqueCityState) return cachedUniqueCityState;
  const { rows } = getIndex();
  const cityStates = new Map<string, Set<string>>();
  for (const r of rows) {
    const cityLw = r.city.toLowerCase();
    const set = cityStates.get(cityLw) ?? new Set<string>();
    set.add(r.state);
    cityStates.set(cityLw, set);
  }
  const unique = new Map<string, string>();
  for (const [city, states] of cityStates) {
    if (states.size === 1) unique.set(city, [...states][0]!);
  }
  cachedUniqueCityState = unique;
  return unique;
}

function impliedStatesFromUniqueCities(textLower: string): string[] {
  const unique = uniqueCityStateMap();
  const found: string[] = [];
  const seen = new Set<string>();
  for (const [city, state] of unique) {
    if (city.length < MIN_SINGLE_WORD_PHRASE && !city.includes(' ')) continue;
    if (!phraseInTextBoundary(textLower, city)) continue;
    if (phraseFollowedByStreetSuffix(textLower, city)) continue;
    if (!seen.has(state)) {
      seen.add(state);
      found.push(state);
    }
  }
  return found;
}

function firstIndexOfPhrase(textLower: string, phraseLower: string): number {
  const compact = escapePhraseForBoundary(phraseLower);
  if (!compact) return -1;
  const m = textLower.match(new RegExp(`\\b${compact}\\b`, 'i'));
  return m?.index ?? -1;
}

function scoreCandidate(
  c: IndexedPlace,
  textLower: string,
  hintedState: string | undefined,
  mentionedStates: string[]
): number | null {
  const cityLw = c.city.toLowerCase();
  const streetName = phraseFollowedByStreetSuffix(textLower, c.phraseLower);
  const cityInText = cityLw !== c.phraseLower && phraseInTextBoundary(textLower, cityLw);

  // "Lalupon Street, Ikoyi" / "Ibadan Close, Ikeja" — skip unless this place is otherwise confirmed
  if (streetName) {
    const stateOk = mentionedStates.includes(c.state);
    if (!stateOk && !cityInText) return null;
  }

  let score = Math.min(c.len, 40);
  if (hintedState && c.state === hintedState) score += 50;
  if (mentionedStates.includes(c.state)) score += 80;
  if (cityInText) score += 100;
  if (c.phraseLower === cityLw) score += 40;
  else score += 25;

  // Wawa / Mowe / Ibafo listings are often written as "off Lagos-Ibadan Expressway"
  // without naming Ogun; don't let that corridor default to Ibadan or a namesake town.
  if (
    c.state === 'Ogun' &&
    /lagos[\s/.-]{0,25}ibadan|ibadan[\s/.-]{0,25}express/.test(textLower)
  ) {
    score += 70;
  }

  const idx = firstIndexOfPhrase(textLower, c.phraseLower);
  if (idx >= 0) score += Math.max(0, 30 - Math.floor(idx / 80));

  return score;
}

function confidenceForMatch(p: IndexedPlace): ResolvedNigeriaPlace['confidence'] {
  const wc = p.phraseLower.split(/\s+/).length;
  if (wc >= 2 || p.phraseLower.length >= 12) return 'high';
  if (p.phraseLower.length >= 7) return 'medium';
  return 'low';
}

/**
 * Best-effort place resolution from unstructured copy (WhatsApp listings, descriptions).
 *
 * Scores every gazetteer hit rather than returning the longest phrase. That way
 * "Ikoyi" wins over the longer-but-ambiguous "Awolowo Road" (also an Ibadan street),
 * and "Ibadan Close" in Ikeja is not treated as Ibadan.
 */
export function resolveNigeriaPlaceFromText(
  rawText: string,
  opts?: { preferredState?: string }
): ResolvedNigeriaPlace | null {
  // Drop thin-rewrite boilerplate that embeds the (often wrong) structured city/state,
  // so it cannot veto distinctive suburb matches from the seller's original copy.
  const cleaned = String(rawText || '')
    .replace(/\blisted for (?:sale|rent) on digit properties:[^\n.]*/gi, ' ')
    .replace(/\bthe property is in\s+\*?\*?[a-z][a-z\s-]{1,40}\*?\*?\.?/gi, ' ')
    .replace(/\ba\s+[a-z][a-z\s-]{2,40}\s+in\s+[a-z][a-z\s-]{2,40}\b/gi, ' ');

  const textLower = normalizeForTypoReplace(cleaned.toLowerCase());
  if (!textLower) return null;
  const withTyposFixed = stripExpresswayNames(applyTypoCorrections(textLower));

  const mentionedStates = [
    ...detectAllNigerianStatesInText(textLower),
    ...detectAllNigerianStatesInText(withTyposFixed),
    ...impliedStatesFromUniqueCities(withTyposFixed),
  ].filter((s, i, arr) => arr.indexOf(s) === i);

  const hinted = opts?.preferredState;

  const { rows, byPhrase } = getIndex();
  const seenPhrase = new Set<string>();
  let best: { place: IndexedPlace; score: number } | null = null;

  for (const row of rows) {
    if (seenPhrase.has(row.phraseLower)) continue;
    if (!phraseInTextBoundary(withTyposFixed, row.phraseLower)) continue;
    seenPhrase.add(row.phraseLower);

    const cands = byPhrase.get(row.phraseLower) ?? [row];
    for (const c of cands) {
      const score = scoreCandidate(c, withTyposFixed, hinted, mentionedStates);
      if (score == null) continue;
      if (!best || score > best.score) best = { place: c, score };
    }
  }

  if (!best) return null;

  const chosen = best.place;
  const suburb =
    chosen.phraseLower === chosen.city.toLowerCase() ? undefined : chosen.phrase;

  return {
    state: chosen.state,
    city: chosen.city,
    suburb,
    matchedPhrase: chosen.phrase,
    confidence: confidenceForMatch(chosen),
  };
}
