import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { consumeRateLimit } from '@/lib/rate-limit';

/**
 * Lightweight bot/abuse gate that runs inside proxy.ts before any database work.
 *
 * Layers (all cheap, no I/O):
 *  1. Hard 403 for known scraper/tool user-agents.
 *  2. Cookie challenge for GET document requests with no `__dp_ok` cookie — a
 *     Set-Cookie + meta-refresh page that real browsers pass transparently but
 *     dumb crawlers (requests/scrapy/axios with a spoofed UA) cannot.
 *  3. Per-IP rate limit (best-effort, per warm instance).
 *
 * Verified search engines and link unfurlers (WhatsApp/Facebook/Twitter etc.)
 * are allowlisted so SEO and share previews keep working.
 */

const GATE_COOKIE = '__dp_ok';
const GATE_COOKIE_MAX_AGE = 60 * 60 * 24; // 1 day

/** Crawlers that must reach pages directly (they don't handle cookie challenges). */
const ALLOWED_BOT_UA = [
  'googlebot',
  'adsbot-google',
  'mediapartners-google',
  'google-inspectiontool',
  'googleother',
  'google-read-aloud',
  'bingbot',
  'bingpreview',
  'msnbot',
  'slurp', // Yahoo
  'duckduckbot',
  'baiduspider',
  'yandex',
  'applebot',
  'facebookexternalhit',
  'facebot',
  'meta-externalagent',
  'meta-externalfetcher',
  'facebookcatalog',
  'twitterbot',
  'linkedinbot',
  'slackbot',
  'discordbot',
  'telegrambot',
  'whatsapp',
  'pinterestbot',
  'redditbot',
  'skypeuripreview',
  'embedly',
  'ia_archiver',
  'archive.org_bot',
  'chrome-lighthouse',
  'gtmetrix',
  'pingdom',
  'uptimerobot',
  'vercel',
];

/** Tool/library user-agents that should never render public pages. */
const BLOCKED_UA = [
  'curl/',
  'wget/',
  'python-requests',
  'python-urllib',
  'aiohttp',
  'httpx',
  'scrapy',
  'httpie',
  'go-http-client',
  'apache-httpclient',
  'restsharp',
  'libwww-perl',
  'lwp::',
  'mechanize',
  'node-fetch',
  'undici',
  'axios',
  'got/',
  'postmanruntime',
  'insomnia',
  'phantomjs',
  'headlesschrome',
  'selenium',
  'puppeteer',
  'playwright',
  'webdriver',
  'zgrab',
  'masscan',
  'nmap',
  'nuclei',
  'sqlmap',
  'nikto',
  'hydra',
];

const uaIncludes = (ua: string, needles: string[]) => {
  const l = ua.toLowerCase();
  return needles.some((n) => l.includes(n));
};

function challengeResponse(request: NextRequest): NextResponse {
  // Meta-refresh reloads the same URL; browsers send the just-set cookie on the
  // retry and get the real page. Crawlers that ignore cookies/refresh stall here.
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><meta http-equiv="refresh" content="1"><title>Checking your browser</title></head><body><script>location.reload();</script><p>Checking your browser&hellip; <a href="">Continue to the site</a></p></body></html>`;
  const res = new NextResponse(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
  res.cookies.set(GATE_COOKIE, '1', {
    path: '/',
    maxAge: GATE_COOKIE_MAX_AGE,
    httpOnly: true,
    // Secure would break the challenge on http://localhost dev
    secure: request.nextUrl.protocol === 'https:',
    sameSite: 'lax',
  });
  return res;
}

function tooMany(retryAfter?: number): NextResponse {
  return new NextResponse('Too Many Requests', {
    status: 429,
    headers: { 'Retry-After': String(retryAfter ?? 60) },
  });
}

/**
 * Run the gate for a document request handled by proxy.ts.
 * Returns a NextResponse to short-circuit with, or null to continue.
 */
export function gateDocumentRequest(request: NextRequest): NextResponse | null {
  const ua = request.headers.get('user-agent') ?? '';

  if (ua && uaIncludes(ua, BLOCKED_UA)) {
    return new NextResponse('Forbidden', { status: 403 });
  }

  const hasGateCookie = request.cookies.has(GATE_COOKIE);
  const isAllowedBot = ua && uaIncludes(ua, ALLOWED_BOT_UA);

  if (!hasGateCookie && !isAllowedBot) {
    return challengeResponse(request);
  }

  const rl = consumeRateLimit(request, 'doc', { windowMs: 60_000, maxAttempts: 180 });
  if (!rl.allowed) return tooMany(rl.retryAfter);

  return null;
}
