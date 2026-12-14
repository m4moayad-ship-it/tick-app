/**
 * التشغيل الميداني.
 * مرآة دوال القاعدة: app.staff_state، app.status_allowed، app.pin_weak، public.kiosk_open (حد المحاولات)،
 * app.point_people (حالة النقطة)، public.staff_request_create (الطلبات).
 */

// ── الحالة بضغطة ───────────────────────────────────────────────────────────────
/** الأزرار (الأحداث) المسجّلة في staff_status. */
export const STATUS_EVENTS = ['on_duty', 'break', 'off_site', 'back'] as const;
export type StatusEvent = (typeof STATUS_EVENTS)[number];

/** حالة الشخص الآن: لم يبدأ، على رأس العمل، استراحة، خارج الموقع، انصرف. */
export const STAFF_STATES = ['none', 'on_duty', 'break', 'off_site', 'left'] as const;
export type StaffState = (typeof STAFF_STATES)[number];

const ALLOWED: Record<StaffState, readonly StatusEvent[]> = {
  none: ['on_duty'],
  left: ['on_duty'],
  on_duty: ['break', 'off_site'],
  break: ['back'],
  off_site: ['back'],
};

/** نفس app.status_allowed. */
export function statusAllowed(state: StaffState, event: StatusEvent): boolean {
  return ALLOWED[state].includes(event);
}

/**
 * الأزرار المتاحة الآن. والحضور مفعّل: "على رأس العمل" يحتاج تسجيل حضور مفتوح (app.status_record).
 */
export function nextStaffStatuses(
  state: StaffState,
  opts: { attendanceOn: boolean; checkedIn: boolean; breakEnabled?: boolean },
): StatusEvent[] {
  return ALLOWED[state].filter(
    (e) =>
      !(e === 'on_duty' && opts.attendanceOn && !opts.checkedIn) &&
      !(e === 'break' && opts.breakEnabled === false),
  );
}

/** الحالة بعد الحدث ("رجعت" = على رأس العمل). */
export function stateAfter(event: StatusEvent): StaffState {
  return event === 'back' ? 'on_duty' : event;
}

/** نفس app.staff_state: آخر حدث خلال 16 ساعة، والانصراف بعده يغلب، وتسجيل الحضور وحده = على رأس العمل. */
export function deriveState(input: {
  lastEvent: { status: StatusEvent; at: Date } | null;
  attendance: { checkInAt: Date; checkOutAt: Date | null } | null;
  attendanceOn: boolean;
  now: Date;
}): { state: StaffState; since: Date | null; checkedIn: boolean } {
  const cutoff = input.now.getTime() - 16 * 3_600_000;
  const ev = input.lastEvent && input.lastEvent.at.getTime() > cutoff ? input.lastEvent : null;
  const att =
    input.attendance &&
    (input.attendance.checkOutAt ?? input.attendance.checkInAt).getTime() > cutoff
      ? input.attendance
      : null;
  const checkedIn = Boolean(att && !att.checkOutAt);
  if (input.attendanceOn && att?.checkOutAt && (!ev || att.checkOutAt >= ev.at)) {
    return { state: 'left', since: att.checkOutAt, checkedIn };
  }
  if (ev) return { state: stateAfter(ev.status), since: ev.at, checkedIn };
  if (checkedIn) return { state: 'on_duty', since: att!.checkInAt, checkedIn };
  return { state: 'none', since: null, checkedIn };
}

// ── الاستراحة ─────────────────────────────────────────────────────────────────
export const BREAK_DEFAULT_MINUTES = 60;
export const BREAK_MIN_MINUTES = 5;
export const BREAK_MAX_MINUTES = 240;

export function breakMinutesValid(m: number): boolean {
  return Number.isInteger(m) && m >= BREAK_MIN_MINUTES && m <= BREAK_MAX_MINUTES;
}

/** المتبقي من الاستراحة بالثواني (سالب = تجاوز). */
export function breakRemainingS(since: Date, breakMinutes: number, now: Date): number {
  return Math.round((since.getTime() + breakMinutes * 60_000 - now.getTime()) / 1000);
}

export function breakOverdue(since: Date, breakMinutes: number, now: Date): boolean {
  return breakRemainingS(since, breakMinutes, now) < 0;
}

// ── حالة النقطة ──────────────────────────────────────────────────────────────
export type Coverage = 'covered' | 'thin' | 'empty' | 'idle';

export interface PointPerson {
  /** المؤقت بلا حساب لا حالة له ويُعدّ حاضراً. */
  state: StaffState | 'temp';
  active_now: boolean;
}

/**
 * مغطاة (الحاضرون ≥ الحد)، ناقصة، فارغة؛ وبلا أحد مناوبته الآن (والنقطة موزعة) = لا مناوبة الآن.
 * نقطة بلا أي توزيع اليوم = فارغة.
 */
export function pointCoverage(
  people: PointPerson[],
  minStaff: number,
): { coverage: Coverage; present: number; expected: number } {
  const now = people.filter((p) => p.active_now);
  const present = now.filter((p) => p.state === 'on_duty' || p.state === 'temp').length;
  if (people.length > 0 && now.length === 0) return { coverage: 'idle', present: 0, expected: 0 };
  const coverage: Coverage = present >= minStaff ? 'covered' : present > 0 ? 'thin' : 'empty';
  return { coverage, present, expected: Math.max(minStaff, now.length) };
}

// ── الرمز من 4 أرقام ─────────────────────────────────────────────────────────
export const PIN_LENGTH = 4;
export const PIN_MAX_FAILS = 5;
export const PIN_LOCK_MINUTES = 15;
export const KIOSK_MAX_FAILS = 20;
export const KIOSK_WINDOW_MINUTES = 15;

/** نفس app.pin_weak: 4 أرقام، ليست مكررة (1111) ولا متسلسلة (1234، 9876). */
export function pinProblem(pin: string): 'format' | 'weak' | null {
  if (!/^[0-9]{4}$/.test(pin)) return 'format';
  if (/^(.)\1{3}$/.test(pin)) return 'weak';
  if ('0123456789'.includes(pin) || '9876543210'.includes(pin)) return 'weak';
  return null;
}

/** نتيجة محاولة خاطئة (مرآة kiosk_open): كم بقي، ومتى يُقفل الموظف أو الجهاز. */
export function pinAttempt(state: {
  userFails: number;
  kioskFails: number;
  kioskWindowAt: Date | null;
  now: Date;
}): {
  userFails: number;
  kioskFails: number;
  result: 'wrong_pin' | 'locked' | 'kiosk_locked';
  left: number;
} {
  const fails = state.userFails + 1;
  const windowExpired =
    !state.kioskWindowAt ||
    state.kioskWindowAt.getTime() < state.now.getTime() - KIOSK_WINDOW_MINUTES * 60_000;
  const kFails = windowExpired ? 1 : state.kioskFails + 1;
  if (kFails >= KIOSK_MAX_FAILS) {
    return {
      userFails: fails >= PIN_MAX_FAILS ? 0 : fails,
      kioskFails: 0,
      result: 'kiosk_locked',
      left: 0,
    };
  }
  if (fails >= PIN_MAX_FAILS)
    return { userFails: 0, kioskFails: kFails, result: 'locked', left: 0 };
  return { userFails: fails, kioskFails: kFails, result: 'wrong_pin', left: PIN_MAX_FAILS - fails };
}

// ── الطلبات ───────────────────────────────────────────────────────────────────
export const REQUEST_KINDS = ['leave', 'permission', 'swap'] as const;
export type RequestKind = (typeof REQUEST_KINDS)[number];
export type RequestStatus = 'pending_peer' | 'pending' | 'approved' | 'rejected' | 'cancelled';

/** نفس قيود staff_requests: الإجازة أيام (حتى 61 يوماً)، الاستئذان ساعات في يوم، التبديل يوم مع زميل. */
export function requestProblem(r: {
  kind: RequestKind;
  fromDay: string;
  toDay?: string | null;
  fromTime?: string | null;
  toTime?: string | null;
  swapWith?: string | null;
  reason: string;
  today: string;
}): 'day' | 'range' | 'time' | 'peer' | 'reason' | null {
  if (!r.fromDay || r.fromDay < r.today) return 'day';
  const reason = r.reason.trim();
  if (reason.length < 3 || reason.length > 500) return 'reason';
  if (r.kind === 'leave') {
    const to = r.toDay || r.fromDay;
    if (to < r.fromDay) return 'range';
    const days = (Date.parse(to) - Date.parse(r.fromDay)) / 86_400_000;
    if (days > 60) return 'range';
  }
  if (r.kind === 'permission' && (!r.fromTime || !r.toTime || r.toTime <= r.fromTime))
    return 'time';
  if (r.kind === 'swap' && !r.swapWith) return 'peer';
  return null;
}

/** التبديل يمر بالزميل أولاً ثم المشرف. */
export function initialRequestStatus(kind: RequestKind): RequestStatus {
  return kind === 'swap' ? 'pending_peer' : 'pending';
}

// ── الخريطة ──────────────────────────────────────────────────────────────────
/** نطاق البلاطات المجانية — نفسه في CSP (apps/web/next.config.ts). */
export const MAP_TILES_ORIGIN = 'https://tiles.openfreemap.org';
export const MAP_STYLE_URL = `${MAP_TILES_ORIGIN}/styles/liberty`;

/** خارج الحدود = المسافة خارج السياج أكبر من صفر (app.geofence_distance). */
export function outsideFence(distanceM: number | null | undefined): boolean {
  return (distanceM ?? 0) > 0;
}

// ── طرق التحضير وخيارات الاستراحة ─────────────────────────────────────
export const QR_MODES = ['off', 'only', 'with_location'] as const;
export type QrMode = (typeof QR_MODES)[number];
export interface AttendanceMethods {
  location: boolean;
  qr: QrMode;
  kiosk: boolean;
}
export const DEFAULT_ATTENDANCE_METHODS: AttendanceMethods = {
  location: true,
  qr: 'off',
  kiosk: true,
};

/** نفس قيد company_settings_attendance_methods_check: طريقة واحدة على الأقل. */
export function attendanceMethodsValid(m: AttendanceMethods): boolean {
  return QR_MODES.includes(m.qr) && (m.location || m.kiosk || m.qr !== 'off');
}

/** نفس app.att_method. */
export function attendanceMethodOn(
  m: Partial<AttendanceMethods> | null | undefined,
  method: 'location' | 'qr' | 'kiosk',
): boolean {
  const v = { ...DEFAULT_ATTENDANCE_METHODS, ...(m ?? {}) };
  return method === 'qr' ? v.qr !== 'off' : v[method];
}

/** الباركود يتجدد كل 30 ثانية وصالح 45 (attendance_qr_issue، return_qr). */
export const QR_REFRESH_S = 30;
export const QR_TTL_S = 45;
const QR_PREFIX = { attendance: 'tick-a:', return: 'tick-r:' } as const;
export type QrKind = keyof typeof QR_PREFIX;

export function qrPayload(kind: QrKind, token: string): string {
  return QR_PREFIX[kind] + token;
}

/** يقرأ نص الباركود الممسوح: نوعه ورمزه، أو null إن لم يكن من تك. */
export function parseQrPayload(text: string): { kind: QrKind; token: string } | null {
  const t = text.trim();
  for (const kind of Object.keys(QR_PREFIX) as QrKind[]) {
    const token = t.startsWith(QR_PREFIX[kind]) ? t.slice(QR_PREFIX[kind].length) : null;
    if (token && /^[0-9a-f]{32}$/.test(token)) return { kind, token };
  }
  return null;
}

export const RETURN_CONFIRM_MODES = ['none', 'supervisor', 'peer'] as const;
export type ReturnConfirmMode = (typeof RETURN_CONFIRM_MODES)[number];
export const CONFIRM_METHODS = ['tap', 'scan'] as const;
export type ConfirmMethod = (typeof CONFIRM_METHODS)[number];

/**
 * نفس app.return_can_confirm: المشرف دائماً، والزميل في وضع زميل فقط بالطريقة المختارة،
 * عضو في نفس الموقع وعلى رأس العمل. لا أحد يؤكد لنفسه.
 */
export function canConfirmReturn(input: {
  mode: Exclude<ReturnConfirmMode, 'none'>;
  method: ConfirmMethod;
  by: 'tap' | 'scan';
  self: boolean;
  manager: boolean;
  sameSite: boolean;
  confirmerState: StaffState;
}): boolean {
  if (input.self) return false;
  if (input.manager) return true;
  return (
    input.mode === 'peer' &&
    input.method === input.by &&
    input.sameSite &&
    input.confirmerState === 'on_duty'
  );
}
