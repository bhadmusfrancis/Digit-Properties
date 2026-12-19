export function formatPrice(amount: number, rentPeriod?: 'day' | 'month' | 'year' | string): string {
  const formatted = new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
  if (rentPeriod && ['day', 'month', 'year'].includes(rentPeriod)) {
    const suffix = rentPeriod === 'day' ? '/day' : rentPeriod === 'month' ? '/month' : '/year';
    return `${formatted}${suffix}`;
  }
  return formatted;
}

export function formatDate(date: Date | string): string {
  return new Intl.DateTimeFormat('en-NG', {
    dateStyle: 'medium',
  }).format(new Date(date));
}

export function getWhatsAppUrl(phone: string, message: string): string {
  const clean = phone.replace(/\D/g, '');
  const num = clean.startsWith('234') ? clean : `234${clean.replace(/^0/, '')}`;
  return `https://wa.me/${num}?text=${encodeURIComponent(message)}`;
}

/** E.164-style href for tel: links (Nigeria-focused normalization). */
export function getTelHref(phone: string): string {
  const d = phone.replace(/\D/g, '');
  if (!d) return '#';
  let n = d;
  if (n.startsWith('0') && n.length >= 10) n = '234' + n.slice(1);
  else if (!n.startsWith('234') && n.length === 10) n = '234' + n;
  return `tel:+${n}`;
}

/** Strip HTML tags for length checks (e.g. rich text descriptions). */
export function stripHtml(html: string): string {
  if (!html) return '';
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Plain text excerpt for meta tags, share blurbs, and link previews. */
export function plainTextExcerpt(
  html: string | null | undefined,
  maxLen: number,
  fallback: string
): string {
  const t = stripHtml(html ?? '').trim();
  const base = (t || stripHtml(fallback).trim() || fallback).trim();
  if (base.length <= maxLen) return base;
  const cut = base.slice(0, maxLen);
  // Never end on a lone high surrogate — half of an emoji pair serializes as a
  // truncated \uXXXX escape and breaks JSON-LD / meta output.
  const last = cut.charCodeAt(cut.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut;
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Rethrow errors from redirect(), notFound(), etc. — they must not be caught. */
export function isNextNavigationError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('digest' in error)) return false;
  const digest = String((error as { digest?: unknown }).digest ?? '');
  return (
    digest.startsWith('NEXT_REDIRECT') ||
    digest.startsWith('NEXT_NOT_FOUND') ||
    // Next.js 15+ notFound()/forbidden() fallback digests
    digest.startsWith('NEXT_HTTP_ERROR_FALLBACK')
  );
}
