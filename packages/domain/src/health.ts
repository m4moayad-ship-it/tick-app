/**
 * صحة النظام: مرآة app.health_job_status و app.usage_level في القاعدة؛ القاعدة هي الحَكَم.
 * المهمة حمراء إن لم تعمل بعد، أو اختفت، أو فشل آخر تشغيل لها، أو تجاوز آخر نجاح مهلتها.
 * الاستهلاك يستخدم capacityLevel (أصفر 70%، أحمر 90%) من platform.ts.
 */
export type JobStatus = 'ok' | 'late' | 'failed' | 'never' | 'missing';

/** المهام المتابعة ومهلة كل منها بالدقائق (ضعف موعدها تقريباً؛ اليومية 26 ساعة). */
export const HEALTH_JOBS = [
  { key: 'daily_reports', lateMinutes: 20 },
  { key: 'storage_retention', lateMinutes: 180 },
  { key: 'field_alerts', lateMinutes: 10 },
  { key: 'contracts', lateMinutes: 26 * 60 },
  { key: 'inventory_alerts', lateMinutes: 26 * 60 },
  { key: 'document_alerts', lateMinutes: 26 * 60 },
  { key: 'scheduler', lateMinutes: 10 },
  { key: 'readiness', lateMinutes: 5 },
  { key: 'push', lateMinutes: 10 },
  { key: 'backup', lateMinutes: 26 * 60 },
] as const;
export type HealthJobKey = (typeof HEALTH_JOBS)[number]['key'];

export function jobStatus(p: {
  exists: boolean;
  lastOkAt: Date | null;
  lastFailedAt: Date | null;
  lateMinutes: number;
  now: Date;
}): JobStatus {
  if (!p.exists) return 'missing';
  if (p.lastFailedAt && (!p.lastOkAt || p.lastFailedAt > p.lastOkAt)) return 'failed';
  if (!p.lastOkAt) return 'never';
  if (p.now.getTime() - p.lastOkAt.getTime() > p.lateMinutes * 60_000) return 'late';
  return 'ok';
}
