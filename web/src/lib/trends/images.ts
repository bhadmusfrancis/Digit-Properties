import OpenAI from 'openai';
import { uploadCfImage } from '@/lib/cf-media';
import Trend from '@/models/Trend';
import type { TrendCategory } from '@/lib/trends/sources';
import type { ResearchSnippet } from '@/lib/trends/research';
import {
  SOURCE_IMAGE_CUE_VISION_PROMPT,
  buildCopyrightSafeTrendImagePrompt,
  isPublicInstitutionSnippet,
  snippetsByMajorSource,
} from '@/lib/trends/copyright';

export type TrendImageLicense = 'unsplash' | 'ai_generated' | 'uploaded' | 'licensed_third_party' | 'source_editorial';

export type TrendImageAttribution = {
  imageUrl?: string;
  /** Pre-rehost media URL (source/OG/stock link) used for cross-post dedupe. */
  originalUrl?: string;
  fromSource: boolean;
  imageSourceName?: string;
  imageSourceUrl?: string;
  imageCredit?: string;
  imageLicense?: TrendImageLicense;
};

type StockCandidate = { url: string; credit: string; photoUrl: string };

/** Unsplash License (https://unsplash.com/license) — free to use with credit.
 *  Pool per category: a used candidate is never assigned to another post. */
const CATEGORY_STOCK: Record<TrendCategory, StockCandidate[]> = {
  'Market Trends': [
    {
      url: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=1600&q=80',
      credit: 'Photo by Sean Pollock on Unsplash',
      photoUrl: 'https://unsplash.com/photos/building-under-blue-sky-PhYq704ffdA',
    },
    {
      url: 'https://images.unsplash.com/photo-1460317442991-0ec209397118?auto=format&fit=crop&w=1600&q=80',
      credit: 'Photo by Joshua Hoehne on Unsplash',
      photoUrl: 'https://unsplash.com/photos/photo-1460317442991-0ec209397118',
    },
    {
      url: 'https://images.unsplash.com/photo-1523217582562-09d0def993a6?auto=format&fit=crop&w=1600&q=80',
      credit: 'Photo by Tierra Mallorca on Unsplash',
      photoUrl: 'https://unsplash.com/photos/photo-1523217582562-09d0def993a6',
    },
  ],
  'Policy & Regulation': [
    {
      url: 'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?auto=format&fit=crop&w=1600&q=80',
      credit: 'Photo by Tingey Injury Law Firm on Unsplash',
      photoUrl: 'https://unsplash.com/photos/brown-wooden-gavel-on-brown-wooden-table-DZpc4UY8Gkc',
    },
    {
      url: 'https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?auto=format&fit=crop&w=1600&q=80',
      credit: 'Photo by Scott Graham on Unsplash',
      photoUrl: 'https://unsplash.com/photos/person-holding-pencil-near-laptop-computer-5fNmWej4tAA',
    },
    {
      url: 'https://images.unsplash.com/photo-1479839672679-a46483c0e7c8?auto=format&fit=crop&w=1600&q=80',
      credit: 'Photo on Unsplash',
      photoUrl: 'https://unsplash.com/photos/photo-1479839672679-a46483c0e7c8',
    },
  ],
  'Lagos Focus': [
    {
      url: 'https://images.unsplash.com/photo-1618828665011-0abd973f7bb8?auto=format&fit=crop&w=1600&q=80',
      credit: 'Photo on Unsplash',
      photoUrl: 'https://unsplash.com/photos/1618828665011-0abd973f7bb8',
    },
    {
      url: 'https://images.unsplash.com/photo-1480074568708-e7d720bb3f09?auto=format&fit=crop&w=1600&q=80',
      credit: 'Photo on Unsplash',
      photoUrl: 'https://unsplash.com/photos/photo-1480074568708-e7d720bb3f09',
    },
    {
      url: 'https://images.unsplash.com/photo-1560518883-ce09059eeffa?auto=format&fit=crop&w=1600&q=80',
      credit: 'Photo by Tierra Mallorca on Unsplash',
      photoUrl: 'https://unsplash.com/photos/white-and-brown-concrete-building-61QvN5bX1ZI',
    },
  ],
  'Abuja & FCT': [
    {
      url: 'https://images.unsplash.com/photo-1611348524140-53c9a25263d6?auto=format&fit=crop&w=1600&q=80',
      credit: 'Photo on Unsplash',
      photoUrl: 'https://unsplash.com/photos/1611348524140-53c9a25263d6',
    },
    {
      url: 'https://images.unsplash.com/photo-1448630360428-65456885c650?auto=format&fit=crop&w=1600&q=80',
      credit: 'Photo on Unsplash',
      photoUrl: 'https://unsplash.com/photos/photo-1448630360428-65456885c650',
    },
    {
      url: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1600&q=80',
      credit: 'Photo by Avi Waxman on Unsplash',
      photoUrl: 'https://unsplash.com/photos/photo-1600585154340-be6161a56a0c',
    },
  ],
  'Port Harcourt & Niger Delta': [
    {
      url: 'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=1600&q=80',
      credit: 'Photo on Unsplash',
      photoUrl: 'https://unsplash.com/photos/1500530855697-b586d89ba3ee',
    },
    {
      url: 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=1600&q=80',
      credit: 'Photo by Dominik Vanyi on Unsplash',
      photoUrl: 'https://unsplash.com/photos/green-grass-field-during-sunset-Hb6-hkdHUss',
    },
    {
      url: 'https://images.unsplash.com/photo-1494526585095-c41746248156?auto=format&fit=crop&w=1600&q=80',
      credit: 'Photo by Milica Spasojevic on Unsplash',
      photoUrl: 'https://unsplash.com/photos/photo-1494526585095-c41746248156',
    },
  ],
  'Events & Exhibitions': [
    {
      url: 'https://images.unsplash.com/photo-1540575467063-178a50c2df87?auto=format&fit=crop&w=1600&q=80',
      credit: 'Photo by Product School on Unsplash',
      photoUrl: 'https://unsplash.com/photos/people-sitting-on-chair-in-front-of-computer-nWvOTe7ZZKQ',
    },
    {
      url: 'https://images.unsplash.com/photo-1505373877841-8d25f7d46678?auto=format&fit=crop&w=1600&q=80',
      credit: 'Photo by Product School on Unsplash',
      photoUrl: 'https://unsplash.com/photos/photo-1505373877841-8d25f7d46678',
    },
    {
      url: 'https://images.unsplash.com/photo-1511578314322-379afb476865?auto=format&fit=crop&w=1600&q=80',
      credit: 'Photo on Unsplash',
      photoUrl: 'https://unsplash.com/photos/photo-1511578314322-379afb476865',
    },
  ],
  'Industry Reports': [
    {
      url: 'https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?auto=format&fit=crop&w=1600&q=80',
      credit: 'Photo by Scott Graham on Unsplash',
      photoUrl: 'https://unsplash.com/photos/person-holding-pencil-near-laptop-computer-5fNmWej4tAA',
    },
    {
      url: 'https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=1600&q=80',
      credit: 'Photo on Unsplash',
      photoUrl: 'https://unsplash.com/photos/photo-1460925895917-afdab827c52f',
    },
    {
      url: 'https://images.unsplash.com/photo-1560523159-4a9692d222f9?auto=format&fit=crop&w=1600&q=80',
      credit: 'Photo on Unsplash',
      photoUrl: 'https://unsplash.com/photos/photo-1560523159-4a9692d222f9',
    },
  ],
  'Investment & Finance': [
    {
      url: 'https://images.unsplash.com/photo-1560520653-9e0e4c89eb11?auto=format&fit=crop&w=1600&q=80',
      credit: 'Photo by Towfiqu barbhuiya on Unsplash',
      photoUrl: 'https://unsplash.com/photos/1560520653-9e0e4c89eb11',
    },
    {
      url: 'https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?auto=format&fit=crop&w=1600&q=80',
      credit: 'Photo on Unsplash',
      photoUrl: 'https://unsplash.com/photos/photo-1611974789855-9c2a0a7236a3',
    },
    {
      url: 'https://images.unsplash.com/photo-1554224155-6726b3ff858f?auto=format&fit=crop&w=1600&q=80',
      credit: 'Photo by Kelly Sikkema on Unsplash',
      photoUrl: 'https://unsplash.com/photos/photo-1554224155-6726b3ff858f',
    },
  ],
  'Housing & Affordability': [
    {
      url: 'https://images.unsplash.com/photo-1560518883-ce09059eeffa?auto=format&fit=crop&w=1600&q=80',
      credit: 'Photo by Tierra Mallorca on Unsplash',
      photoUrl: 'https://unsplash.com/photos/white-and-brown-concrete-building-61QvN5bX1ZI',
    },
    {
      url: 'https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=1600&q=80',
      credit: 'Photo by Milica Spasojevic on Unsplash',
      photoUrl: 'https://unsplash.com/photos/photo-1512917774080-9991f1c4c750',
    },
    {
      url: 'https://images.unsplash.com/photo-1564013799919-ab600027ffc6?auto=format&fit=crop&w=1600&q=80',
      credit: 'Photo by Milica Spasojevic on Unsplash',
      photoUrl: 'https://unsplash.com/photos/photo-1564013799919-ab600027ffc6',
    },
  ],
  'Land & Titling': [
    {
      url: 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=1600&q=80',
      credit: 'Photo by Dominik Vanyi on Unsplash',
      photoUrl: 'https://unsplash.com/photos/green-grass-field-during-sunset-Hb6-hkdHUss',
    },
    {
      url: 'https://images.unsplash.com/photo-1500534314209-a25ddb2bd429?auto=format&fit=crop&w=1600&q=80',
      credit: 'Photo on Unsplash',
      photoUrl: 'https://unsplash.com/photos/photo-1500534314209-a25ddb2bd429',
    },
    {
      url: 'https://images.unsplash.com/photo-1493809842364-78817add7ffb?auto=format&fit=crop&w=1600&q=80',
      credit: 'Photo by Milica Spasojevic on Unsplash',
      photoUrl: 'https://unsplash.com/photos/photo-1493809842364-78817add7ffb',
    },
  ],
};

function isUsableImageUrl(url?: string): url is string {
  if (!url) return false;
  if (!/^https?:\/\//i.test(url)) return false;
  if (url.includes('placeholder') || url.includes('default-avatar')) return false;
  return true;
}

async function uploadRemote(url: string): Promise<string | undefined> {
  try {
    const upload = await uploadCfImage({ url }, { folder: 'trends' });
    return upload.url;
  } catch {
    return undefined;
  }
}

async function visionFriendlyUrl(url: string): Promise<string> {
  if (!/\.avif(\?|$)/i.test(url) && !/[?&]format=avif\b/i.test(url)) return url;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return url;
    const sharp = (await import('sharp')).default;
    const jpeg = await sharp(Buffer.from(await res.arrayBuffer()), { failOn: 'none' })
      .jpeg({ quality: 85 })
      .toBuffer();
    const upload = await uploadCfImage(
      { buffer: jpeg, contentType: 'image/jpeg', fileName: 'cue-ref.jpg' },
      { folder: 'trends/cue-refs' }
    );
    return upload.url;
  } catch {
    return url;
  }
}

async function visualCuesFromSourceImage(
  client: OpenAI,
  imageUrl: string
): Promise<string | undefined> {
  try {
    const visionUrl = await visionFriendlyUrl(imageUrl);
    const result = await client.chat.completions.create({
      model: 'gpt-4o-mini',
      max_tokens: 220,
      temperature: 0.2,
      messages: [
        { role: 'system', content: SOURCE_IMAGE_CUE_VISION_PROMPT },
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: 'Extract thematic cues from this reference image for an original editorial illustration.',
            },
            { type: 'image_url', image_url: { url: visionUrl, detail: 'low' } },
          ],
        },
      ],
    });
    const text = result.choices[0]?.message?.content?.trim();
    return text || undefined;
  } catch (e) {
    console.warn('[trends/images] source cue vision failed', (e as Error).message);
    return undefined;
  }
}

function textualCuesFromSnippet(snippet: ResearchSnippet): string | undefined {
  const parts = [
    snippet.name ? `Source context: ${snippet.name}` : '',
    snippet.title ? `Headline theme: ${snippet.title}` : '',
    snippet.description ? `Summary theme: ${snippet.description}` : '',
  ].filter(Boolean);
  return parts.length ? parts.join('. ') : undefined;
}

async function generateEditorialImage(input: {
  title: string;
  excerpt: string;
  category: TrendCategory;
  visualCues?: string;
  allowPublicInstitutionVisuals?: boolean;
  publicInstitutionName?: string;
}): Promise<string | undefined> {
  if (!process.env.OPENAI_API_KEY) return undefined;
  try {
    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const prompt = buildCopyrightSafeTrendImagePrompt({
      title: input.title,
      excerpt: input.excerpt,
      category: input.category,
      visualCues: input.visualCues,
      allowPublicInstitutionVisuals: input.allowPublicInstitutionVisuals,
      publicInstitutionName: input.publicInstitutionName,
    });
    const result = await client.images.generate({
      model: 'gpt-image-1',
      prompt,
      size: '1536x1024',
    });
    const base64 = result.data?.[0]?.b64_json;
    if (!base64) return undefined;
    const upload = await uploadCfImage(
      { base64, contentType: 'image/png' },
      { folder: 'trends' }
    );
    return upload.url;
  } catch (e) {
    console.warn('[trends/images] generate failed', (e as Error).message);
    return undefined;
  }
}

/** Media URLs already illustrating a trend post — both stored hero URLs and
 *  the original pre-rehost links. A used media URL is never reused. */
async function usedTrendImageUrls(extra?: ReadonlySet<string>): Promise<Set<string>> {
  const used = new Set<string>(extra ?? []);
  try {
    const [heroes, originals] = await Promise.all([
      Trend.distinct('imageUrl'),
      Trend.distinct('imageOriginalUrl'),
    ]);
    for (const u of [...heroes, ...originals]) {
      if (typeof u === 'string' && u.trim()) used.add(u.trim());
    }
  } catch {
    // DB unavailable (e.g. dry-run outside app context) — dedupe on `extra` only.
  }
  return used;
}

/** Deterministic pick so retries for the same article land on the same candidate. */
function hashPick<T>(seed: string, arr: T[]): T {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return arr[Math.abs(h) % arr.length];
}

/**
 * Resolve hero image, prioritizing the major content source:
 * 1. Public-institution OG/official image from the richest source (rehost + credit)
 * 2. Other public-institution sources with images (by content richness)
 * 3. Original AI hero, cued by the major source (may depict that public institution)
 * 4. Category Unsplash stock
 *
 * Media already used by any other trend post (hero URL or pre-rehost original)
 * is skipped at every step — two posts never share the same image.
 */
export async function resolveTrendImage(opts: {
  title: string;
  excerpt: string;
  category: TrendCategory;
  snippets?: ResearchSnippet[];
  /** URLs claimed earlier in the same generation batch (not yet persisted). */
  reservedImageUrls?: ReadonlySet<string>;
}): Promise<TrendImageAttribution> {
  const snippets = Array.isArray(opts.snippets) ? opts.snippets : [];
  const ranked = snippetsByMajorSource(snippets);
  const major = ranked[0];
  const used = await usedTrendImageUrls(opts.reservedImageUrls);
  const isUsed = (u?: string) => !!u && used.has(u.trim());

  // 1–2: Prefer official / public-institution imagery from the major (then other) sources.
  const publicWithImages = ranked.filter(
    (s) => isPublicInstitutionSnippet(s) && isUsableImageUrl(s.imageUrl) && !isUsed(s.imageUrl)
  );
  for (const snippet of publicWithImages) {
    const uploaded = await uploadRemote(snippet.imageUrl!);
    if (!uploaded) continue;
    return {
      imageUrl: uploaded,
      originalUrl: snippet.imageUrl,
      fromSource: true,
      imageSourceName: snippet.name,
      imageSourceUrl: snippet.url,
      imageCredit: `Image via ${snippet.name}`,
      imageLicense: 'source_editorial',
    };
  }

  // 3: AI generation cued by major source (and public-institution allowance when applicable).
  let visualCues: string | undefined;
  const client = process.env.OPENAI_API_KEY
    ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
    : null;

  const cueCandidates = [
    major,
    ...ranked.filter((s) => s !== major && isUsableImageUrl(s.imageUrl)),
    ...ranked.filter((s) => s !== major && s.ok),
  ].filter(Boolean) as ResearchSnippet[];

  for (const snippet of cueCandidates) {
    if (isUsableImageUrl(snippet.imageUrl) && client) {
      visualCues = await visualCuesFromSourceImage(client, snippet.imageUrl);
    }
    if (!visualCues) visualCues = textualCuesFromSnippet(snippet);
    if (visualCues) break;
  }

  const publicMajor = major && isPublicInstitutionSnippet(major) ? major : publicWithImages[0];
  const generated = await generateEditorialImage({
    title: opts.title,
    excerpt: opts.excerpt,
    category: opts.category,
    visualCues,
    allowPublicInstitutionVisuals: Boolean(publicMajor),
    publicInstitutionName: publicMajor?.name,
  });
  if (generated) {
    return {
      imageUrl: generated,
      originalUrl: generated,
      fromSource: false,
      imageSourceName: 'Digit Properties',
      imageCredit: 'AI-generated image for Digit Properties editorial use',
      imageLicense: 'ai_generated',
    };
  }

  // 4: Category stock — never reuse a media URL already illustrating a post.
  const unusedStock = (CATEGORY_STOCK[opts.category] ?? []).filter((c) => !isUsed(c.url));
  if (unusedStock.length > 0) {
    const stock = hashPick(`${opts.category}:${opts.title}`, unusedStock);
    const uploadedStock = await uploadRemote(stock.url);
    return {
      imageUrl: uploadedStock ?? stock.url,
      originalUrl: stock.url,
      fromSource: false,
      imageSourceName: 'Unsplash',
      imageSourceUrl: stock.photoUrl,
      imageCredit: `${stock.credit} · Unsplash License`,
      imageLicense: 'unsplash',
    };
  }

  // Everything in the pool is taken — leave the hero empty (UI shows TextPicture).
  return { fromSource: false };
}

/** Short credit line for captions / footer. */
export function formatImageCreditLine(attrs: {
  imageCredit?: string | null;
  imageSourceName?: string | null;
  imageSourceUrl?: string | null;
  imageLicense?: string | null;
}): string | null {
  const credit = attrs.imageCredit?.trim();
  if (credit) {
    if (attrs.imageSourceUrl) return `${credit} (${attrs.imageSourceUrl})`;
    return credit;
  }
  if (attrs.imageSourceName && attrs.imageSourceUrl) {
    return `Image: ${attrs.imageSourceName} — ${attrs.imageSourceUrl}`;
  }
  return null;
}
