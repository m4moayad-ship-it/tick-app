/**
 * قواعد التقارير: مرآة app.on_time ودوال report_* في القاعدة.
 */
export const ON_TIME_GRACE_MIN = 5;

/** بدأت في الوقت: خلال 5 دقائق من موعدها */
export function startedOnTime(startedAt: Date | null, dueAt: Date): boolean {
  return startedAt !== null && startedAt.getTime() <= dueAt.getTime() + ON_TIME_GRACE_MIN * 60_000;
}

export type DelayBucket = 'on_time' | 'm15' | 'm30' | 'm60' | 'over60';

/** شريحة تأخر البدء: في الوقت، حتى 15، حتى 30، حتى 60، أكثر من ساعة */
export function delayBucket(startedAt: Date, dueAt: Date): DelayBucket {
  const late = (startedAt.getTime() - dueAt.getTime()) / 60_000;
  if (late <= ON_TIME_GRACE_MIN) return 'on_time';
  if (late <= 15) return 'm15';
  if (late <= 30) return 'm30';
  if (late <= 60) return 'm60';
  return 'over60';
}

/** نسبة مئوية مقرّبة، و null حين لا يوجد ما يُقاس */
export function pct(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 100) : null;
}

/**
 * توقف تم تجنبه: النقص الذي حُل قبل موعد المهمة كان سيُكتشف عند البدء لولا الفحص المسبق،
 * فمدة حله ساعات توقف لم تحدث.
 */
export function avoidedHours(
  shortages: Array<{ createdAt: Date; resolvedAt: Date; dueAt: Date }>,
): number {
  const ms = shortages
    .filter((s) => s.resolvedAt.getTime() <= s.dueAt.getTime())
    .reduce((n, s) => n + (s.resolvedAt.getTime() - s.createdAt.getTime()), 0);
  return Math.round((ms / 3_600_000) * 10) / 10;
}
