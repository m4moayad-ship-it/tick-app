/** الأوقات في بيانات العرض نسبية لـ"اليوم" بتوقيت الرياض (UTC+3 بدون توقيت صيفي). */
const RIYADH_OFFSET_MS = 3 * 60 * 60 * 1000;

export function riyadhToday(now = new Date()): { y: number; m: number; d: number } {
  const local = new Date(now.getTime() + RIYADH_OFFSET_MS);
  return { y: local.getUTCFullYear(), m: local.getUTCMonth(), d: local.getUTCDate() };
}

/** ISO لساعة ودقيقة بتوقيت الرياض، مع إزاحة أيام. */
export function at(hour: number, minute = 0, dayOffset = 0, now = new Date()): string {
  const { y, m, d } = riyadhToday(now);
  return new Date(Date.UTC(y, m, d + dayOffset, hour, minute) - RIYADH_OFFSET_MS).toISOString();
}

/** ISO بعد/قبل عدد من الدقائق من الآن. */
export function minutesFromNow(minutes: number, now = new Date()): string {
  return new Date(now.getTime() + minutes * 60_000).toISOString();
}

export function daysFromNow(days: number, now = new Date()): string {
  return new Date(now.getTime() + days * 86_400_000).toISOString();
}
