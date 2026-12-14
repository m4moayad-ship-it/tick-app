/**
 * الجدولة: مرآة دوال Postgres app.rrule_valid / app.rrule_matches / app.schedule_slots / app.rotation_pick.
 * المنشئ يستخدمها لمعاينة المواعيد قبل الحفظ؛ القاعدة هي المرجع عند التوليد. التواريخ نصوص YYYY-MM-DD بلا مناطق زمنية.
 */

export const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as const;
export type Weekday = (typeof WEEKDAYS)[number];
export type Freq = 'DAILY' | 'WEEKLY' | 'MONTHLY';

export interface Recurrence {
  freq: Freq;
  interval: number;
  /** أيام الأسبوع، ومع الشهري يمكن ترتيب: 1FR أول جمعة، -1TH آخر خميس. */
  byDay?: string[];
  byMonthDay?: number[];
  /** آخر يوم (شامل) */
  until?: string;
}

const DAY_MS = 86_400_000;

function toUtc(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y!, m! - 1, d!);
}

export function addDays(day: string, n: number): string {
  return new Date(toUtc(day) + n * DAY_MS).toISOString().slice(0, 10);
}

/** 0 = الأحد */
export function dayOfWeek(day: string): number {
  return new Date(toUtc(day)).getUTCDay();
}

function daysBetween(a: string, b: string): number {
  return Math.round((toUtc(b) - toUtc(a)) / DAY_MS);
}

function lastDayOfMonth(day: string): string {
  const d = new Date(toUtc(day));
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
}

export function parseRrule(rule: string): Recurrence | null {
  const parts = new Map<string, string>();
  for (const part of rule.toUpperCase().replace(/\s/g, '').split(';')) {
    const [k, v] = part.split('=');
    if (!k || !v || parts.has(k)) return null;
    parts.set(k, v);
  }
  const freq = parts.get('FREQ');
  if (freq !== 'DAILY' && freq !== 'WEEKLY' && freq !== 'MONTHLY') return null;
  const r: Recurrence = { freq, interval: 1 };
  for (const [k, v] of parts) {
    if (k === 'FREQ') continue;
    if (k === 'INTERVAL') {
      if (!/^\d+$/.test(v)) return null;
      r.interval = Number(v);
      if (r.interval < 1 || r.interval > 366) return null;
    } else if (k === 'UNTIL') {
      if (!/^\d{8}/.test(v)) return null;
      r.until = `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}`;
      if (Number.isNaN(toUtc(r.until)) || addDays(r.until, 0) !== r.until) return null;
    } else if (k === 'BYDAY') {
      const days = v.split(',');
      for (const d of days) {
        const m = /^([+-]?\d)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(d);
        if (!m) return null;
        if (m[1] !== undefined) {
          const ord = Number(m[1]);
          if (freq !== 'MONTHLY' || ord === 0 || ord < -5 || ord > 5) return null;
        }
      }
      r.byDay = days;
    } else if (k === 'BYMONTHDAY') {
      const days = v.split(',').map((d) => (/^[+-]?\d{1,2}$/.test(d) ? Number(d) : NaN));
      if (days.some((d) => Number.isNaN(d) || d === 0 || d < -31 || d > 31)) return null;
      r.byMonthDay = days;
    } else {
      return null;
    }
  }
  return r;
}

export function rruleValid(rule: string): boolean {
  return rule.length <= 300 && parseRrule(rule) !== null;
}

export function buildRrule(r: Recurrence): string {
  const parts = [`FREQ=${r.freq}`];
  if (r.interval > 1) parts.push(`INTERVAL=${r.interval}`);
  if (r.byDay?.length) parts.push(`BYDAY=${r.byDay.join(',')}`);
  if (r.byMonthDay?.length) parts.push(`BYMONTHDAY=${r.byMonthDay.join(',')}`);
  if (r.until) parts.push(`UNTIL=${r.until.replaceAll('-', '')}`);
  return parts.join(';');
}

/** هل يقع الموعد في هذا اليوم؟ (الأسبوع يبدأ الأحد) */
export function rruleMatches(rule: string | Recurrence, start: string, day: string): boolean {
  const r = typeof rule === 'string' ? parseRrule(rule) : rule;
  if (!r || day < start || r.interval < 1) return false;
  if (r.until && day > r.until) return false;
  const code = WEEKDAYS[dayOfWeek(day)]!;
  if (r.freq === 'DAILY') {
    return daysBetween(start, day) % r.interval === 0 && (!r.byDay || r.byDay.includes(code));
  }
  if (r.freq === 'WEEKLY') {
    const weeks = Math.floor(
      daysBetween(addDays(start, -dayOfWeek(start)), addDays(day, -dayOfWeek(day))) / 7,
    );
    if (weeks % r.interval !== 0) return false;
    return (r.byDay ?? [WEEKDAYS[dayOfWeek(start)]!]).includes(code);
  }
  const [sy, sm] = start.split('-').map(Number);
  const [dy, dm, dd] = day.split('-').map(Number);
  if ((dy! * 12 + dm! - (sy! * 12 + sm!)) % r.interval !== 0) return false;
  const last = lastDayOfMonth(day);
  if (r.byDay) {
    const nth = Math.floor((dd! - 1) / 7) + 1;
    const nthLast = -(Math.floor(daysBetween(day, last) / 7) + 1);
    return r.byDay.some((d) => {
      if (d.slice(-2) !== code) return false;
      if (d.length === 2) return true;
      const ord = Number(d.slice(0, -2));
      return ord === nth || ord === nthLast;
    });
  }
  if (r.byMonthDay) {
    return r.byMonthDay.some((d) => d === dd || (d < 0 && day === addDays(last, d + 1)));
  }
  return Number(start.slice(8, 10)) === dd;
}

/** الأيام التي يقع فيها الموعد من يوم البداية (شامل) لعدد أيام */
export function occurrenceDays(
  rule: string | Recurrence,
  start: string,
  from: string,
  days: number,
): string[] {
  const out: string[] = [];
  for (let i = 0; i < days; i++) {
    const day = addDays(from, i);
    if (rruleMatches(rule, start, day)) out.push(day);
  }
  return out;
}

export type ExceptionAction = 'skip' | 'retime' | 'resize';

export interface CalendarExceptionLike {
  id: string;
  startsOn: string;
  endsOn: string;
  fromTime?: string | null;
  toTime?: string | null;
  action: ExceptionAction;
  times?: string[] | null;
  sizeFactor?: number | null;
  createdAt?: string;
}

export interface Slot {
  /** HH:MM */
  at: string;
  size: number;
  skippedBy: string | null;
}

const hhmm = (t: string) => t.slice(0, 5);

/** مواعيد يوم بعد الاستثناءات: تغيير الوقت (آخر واحد يغلب)، والحجم بحاصل ضرب المعاملات، ثم التخطي (بنافذة وقت إن وُجدت) */
export function scheduleSlots(
  times: string[],
  size: number,
  exceptions: CalendarExceptionLike[],
  day: string,
): Slot[] {
  const today = exceptions
    .filter((e) => day >= e.startsOn && day <= e.endsOn)
    .sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? ''));
  let slotTimes = times.map(hhmm);
  let factor = 1;
  for (const e of today) {
    if (e.action === 'retime' && e.times?.length) slotTimes = e.times.map(hhmm);
    if (e.action === 'resize' && e.sizeFactor) factor *= e.sizeFactor;
  }
  return [...new Set(slotTimes)].sort().map((at) => {
    const skip = today.find(
      (e) =>
        e.action === 'skip' &&
        (!e.fromTime || !e.toTime || (at >= hhmm(e.fromTime) && at <= hhmm(e.toTime))),
    );
    return { at, size: Math.round(size * factor * 100) / 100, skippedBy: skip?.id ?? null };
  });
}

export interface RotationCandidate {
  userId: string;
  present: boolean;
  qualified: boolean;
  /** مهام آخر 7 أيام */
  taskCount: number;
  expectedMinutes: number;
  /** آخر إسناد (ISO) أو null */
  lastAssignedAt: string | null;
}

/** التناوب العادل: الحاضر المؤهل الأقل عدداً، ثم دقائق، ثم الأقدم إسناداً، ثم المعرّف */
export function pickRotation(candidates: RotationCandidate[]): string | null {
  const eligible = candidates.filter((c) => c.present && c.qualified);
  eligible.sort(
    (a, b) =>
      a.taskCount - b.taskCount ||
      a.expectedMinutes - b.expectedMinutes ||
      (a.lastAssignedAt === b.lastAssignedAt
        ? 0
        : a.lastAssignedAt === null
          ? -1
          : b.lastAssignedAt === null
            ? 1
            : a.lastAssignedAt.localeCompare(b.lastAssignedAt)) ||
      a.userId.localeCompare(b.userId),
  );
  return eligible[0]?.userId ?? null;
}

/** المسافة بالمتر (هافرساين) — مرآة app.distance_m */
export function distanceM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return Math.round(2 * 6_371_000 * Math.asin(Math.sqrt(a)));
}

// ── الهجري (أم القرى) عبر Intl، بلا مكتبات ──────────────────────────────────────

export interface HijriDate {
  year: number;
  month: number;
  day: number;
}

const hijriFormat = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', {
  timeZone: 'UTC',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
});

export function toHijri(day: string): HijriDate {
  const parts = hijriFormat.formatToParts(new Date(toUtc(day)));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { year: get('year'), month: get('month'), day: get('day') };
}

/** يحوّل تاريخاً هجرياً لميلادي بالبحث حول تقدير قريب (أم القرى يختلف عن الحسابي بيوم أو يومين) */
export function fromHijri(h: HijriDate): string | null {
  // 1 محرم 1 هـ = 622-07-19 (ميلادي مُمدّد)؛ السنة ≈ 354.367 يوماً والشهر ≈ 29.5306
  const offset = Math.round((h.year - 1) * 354.367 + (h.month - 1) * 29.5306 + (h.day - 1));
  const base = addDays('2000-01-01', offset - 503_105);
  for (let delta = 0; delta <= 12; delta++) {
    for (const day of [addDays(base, delta), addDays(base, -delta)]) {
      const x = toHijri(day);
      if (x.year === h.year && x.month === h.month && x.day === h.day) return day;
    }
  }
  return null;
}

/** نطاق ميلادي لأيام من شهر هجري (مثلاً رمضان كاملاً: من 1 إلى آخره) */
export function hijriRange(
  year: number,
  month: number,
  fromDay = 1,
  toDay?: number,
): { startsOn: string; endsOn: string } | null {
  const startsOn = fromHijri({ year, month, day: fromDay });
  if (!startsOn) return null;
  if (toDay) {
    const endsOn = fromHijri({ year, month, day: toDay });
    return endsOn ? { startsOn, endsOn } : null;
  }
  // آخر يوم في الشهر: اليوم قبل أول الشهر التالي
  const next =
    month === 12 ? { year: year + 1, month: 1, day: 1 } : { year, month: month + 1, day: 1 };
  const nextStart = fromHijri(next);
  return nextStart ? { startsOn, endsOn: addDays(nextStart, -1) } : null;
}
