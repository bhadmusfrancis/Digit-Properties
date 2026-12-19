/**
 * Temporary festive theme (Christmas & New Year).
 *
 * Active automatically from December 1 through January 7 (local time).
 * To remove the theme early, revert the festive commit; nothing else
 * needs to change since every hook below is gated on FESTIVE_ENABLED.
 */
export function isFestiveSeason(date = new Date()): boolean {
  const month = date.getMonth();
  const day = date.getDate();
  if (month === 11) return day >= 1; // December
  if (month === 0) return day <= 7; // first week of January
  return false;
}

export const FESTIVE_ENABLED = isFestiveSeason();
