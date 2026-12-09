/**
 * Formats a calendar date in Indian Standard Time (Asia/Kolkata, UTC+05:30) as YYYY-MM-DD.
 * Prevents off-by-one-day drift on expiry checks, camp schedules, and forecasts between 00:00 and 05:29 IST.
 */
export function getTodayIstIso(daysOffset = 0, referenceDate = new Date()): string {
  const shifted = new Date(referenceDate.getTime() + daysOffset * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(shifted);
}
