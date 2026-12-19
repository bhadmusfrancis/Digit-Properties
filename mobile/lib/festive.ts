/**
 * Temporary festive theme (Christmas & New Year).
 *
 * Active automatically from December 1 through January 7 (local time).
 * To remove the theme early, revert the festive commit; everything is
 * gated on FESTIVE_ENABLED.
 */
export function isFestiveSeason(date = new Date()): boolean {
  const month = date.getMonth();
  const day = date.getDate();
  if (month === 11) return day >= 1; // December
  if (month === 0) return day <= 7; // first week of January
  return false;
}

export const FESTIVE_ENABLED = isFestiveSeason();

export const festiveColors = {
  nightGreen: '#0b3b2e',
  pine: '#065f46',
  pineSoft: '#0f766e',
  crimson: '#991b1b',
  gold: '#fbbf24',
  goldSoft: '#fde68a',
  mint: '#a7f3d0',
  sky: '#7dd3fc',
} as const;

export const FESTIVE_BULB_COLORS = ['#ff5a5a', '#ffd166', '#4ade80', '#7dd3fc', '#f9a8d4'];

/** Festive variant of greetingForNow for the home hero. */
export function festiveGreeting(name?: string | null): string {
  const first = name?.trim().split(/\s+/)[0];
  const hello = new Date().getMonth() === 0 ? 'Happy New Year' : 'Merry Christmas';
  return first ? `${hello}, ${first}` : hello;
}
