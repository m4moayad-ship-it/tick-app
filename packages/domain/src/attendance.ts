/**
 * الحضور: مرآة منطق public.attendance_check_in في القاعدة (التأخير، علامات الموقع المشبوه، الدقة).
 * الواجهة تستخدمها لتنبيه الشخص قبل الإرسال؛ القاعدة هي الحَكَم.
 */
import { distanceM } from './schedule.ts';

export type AttendanceFlag =
  | 'low_accuracy'
  | 'mock_location'
  | 'stale_position'
  | 'impossible_speed'
  | 'repeated_position'
  | 'offline';

export const MOCK_ACCURACY_M = 3;
export const STALE_POSITION_S = 120;
export const MAX_SPEED_KMH = 250;

/** الدقة مقبولة؟ (المجهولة مرفوضة) */
export function accuracyAccepted(
  accuracyM: number | null | undefined,
  maxAccuracyM = 100,
): boolean {
  return accuracyM !== null && accuracyM !== undefined && accuracyM <= maxAccuracyM;
}

/** دقائق التأخير بعد المهلة (0 إن لم يتأخر) */
export function lateMinutes(checkIn: Date, shiftStart: Date, graceMinutes = 5): number {
  return Math.max(
    0,
    Math.floor((checkIn.getTime() - shiftStart.getTime()) / 60_000) - graceMinutes,
  );
}

/** دقائق الخروج قبل نهاية المناوبة */
export function earlyMinutes(checkOut: Date, shiftEnd: Date): number {
  return Math.max(0, Math.floor((shiftEnd.getTime() - checkOut.getTime()) / 60_000));
}

export interface PreviousFix {
  lat: number;
  lng: number;
  at: Date;
}

/** علامات الموقع المشبوه: لا تمنع الدخول، بل ترسله للمراجعة */
export function suspicionFlags(input: {
  lat: number;
  lng: number;
  accuracyM: number;
  positionAgeS: number;
  now: Date;
  previous: PreviousFix | null;
}): AttendanceFlag[] {
  const flags: AttendanceFlag[] = [];
  if (input.accuracyM < MOCK_ACCURACY_M) flags.push('mock_location');
  if (input.positionAgeS > STALE_POSITION_S) flags.push('stale_position');
  const p = input.previous;
  if (p) {
    const round6 = (x: number) => Math.round(x * 1e6);
    if (round6(p.lat) === round6(input.lat) && round6(p.lng) === round6(input.lng))
      flags.push('repeated_position');
    const hours = Math.max((input.now.getTime() - p.at.getTime()) / 3_600_000, 1 / 60);
    if (distanceM(p.lat, p.lng, input.lat, input.lng) / 1000 / hours > MAX_SPEED_KMH)
      flags.push('impossible_speed');
  }
  return flags;
}
