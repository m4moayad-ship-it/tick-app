/**
 * لوحة صاحب المنصة. مرآة supabase/migrations/20261125100000_platform_console.sql:
 * القاعدة تقرر (الإيقاف التلقائي بعد المهلة، الحراسة بالتحقق بخطوتين)، وهذه تبني التنبيهات والجدول في الواجهة.
 */

export const DB_LIMIT_BYTES = 500 * 1024 * 1024;
export const FILES_LIMIT_BYTES = 1024 * 1024 * 1024;
/** تحذير السعة عند 70% وخطر عند 90% */
export const CAPACITY_WARN = 0.7;
export const CAPACITY_CRITICAL = 0.9;
/** الشركة الخاملة: بلا نشاط هذه المدة (والشركة أقدم منها) */
export const INACTIVE_DAYS = 7;
/** تذكير نهاية العقد قبل 30 و7 أيام ويوم */
export const CONTRACT_REMINDERS = [30, 7, 1] as const;

export type Level = 'info' | 'warning' | 'critical';
export type CapacityLevel = 'ok' | 'warning' | 'critical';

const DAY = 86_400_000;

/** فرق الأيام بين تاريخين بصيغة YYYY-MM-DD (موجب = في المستقبل). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
}

/** تاريخ اليوم بتوقيت الرياض (YYYY-MM-DD)، مثل الجدولة اليومية في القاعدة. */
export function riyadhDay(now: Date): string {
  return new Date(now.getTime() + 3 * 3_600_000).toISOString().slice(0, 10);
}

export function capacityLevel(used: number, limit: number): CapacityLevel {
  if (limit <= 0) return 'critical';
  const r = used / limit;
  return r >= CAPACITY_CRITICAL ? 'critical' : r >= CAPACITY_WARN ? 'warning' : 'ok';
}

export type ContractStage =
  | { kind: 'ended'; days: number; graceLeft: number | null }
  | { kind: 'ending'; days: number; step: (typeof CONTRACT_REMINDERS)[number] }
  | null;

/**
 * مرحلة العقد: انتهى (ومتبقي المهلة إن كان الإيقاف تلقائياً)، أو قريب من نهايته عند 30 أو 7 أيام أو يوم.
 * `days` = الأيام المتبقية (سالبة بعد النهاية).
 */
export function contractStage(
  endsOn: string | null,
  today: string,
  auto?: { autoSuspend: boolean; graceDays: number },
): ContractStage {
  if (!endsOn) return null;
  const days = daysBetween(today, endsOn);
  if (days < 0)
    return {
      kind: 'ended',
      days,
      // يوقف الفحص اليومي الشركة حين يتجاوز اليوم النهاية + المهلة
      graceLeft: auto?.autoSuspend ? Math.max(0, auto.graceDays + days + 1) : null,
    };
  const step = [...CONTRACT_REMINDERS].reverse().find((s) => days <= s);
  return step === undefined ? null : { kind: 'ending', days, step };
}

export function isInactive(
  lastActivity: string | null,
  createdAt: string,
  now: Date,
  days = INACTIVE_DAYS,
): boolean {
  const limit = now.getTime() - days * DAY;
  if (Date.parse(createdAt) > limit) return false;
  return lastActivity === null || Date.parse(lastActivity) < limit;
}

export interface PlatformCompanyRow {
  id: string;
  name: unknown;
  status: 'active' | 'suspended';
  seat_limit: number | null;
  seats_used: number;
  managers: number;
  created_at: string;
  contract_ends: string | null;
  auto_suspend: boolean;
  last_activity: string | null;
  open_support: number;
  late: number;
  active_7d: number;
}

export interface PlatformHealth {
  db_bytes: number;
  db_limit: number;
  files_bytes: number;
  files_limit: number;
}

export type PlatformAlert =
  | { kind: 'contract_ended'; level: Level; companyId: string; days: number }
  | { kind: 'contract_ending'; level: Level; companyId: string; days: number }
  | { kind: 'seats_full'; level: Level; companyId: string; used: number; limit: number }
  | { kind: 'inactive'; level: Level; companyId: string; since: string | null }
  | { kind: 'no_manager'; level: Level; companyId: string }
  | { kind: 'support'; level: Level; companyId: string; count: number }
  | { kind: 'capacity'; level: Level; resource: 'db' | 'files'; ratio: number };

const RANK: Record<Level, number> = { critical: 0, warning: 1, info: 2 };

/** تنبيهات النظرة العامة، الأخطر أولاً. الشركات الموقوفة لا تُنبَّه إلا عن طلب دعم مفتوح. */
export function platformAlerts(
  companies: PlatformCompanyRow[],
  health: PlatformHealth | null,
  now: Date,
  graceDaysFor: (id: string) => number = () => 7,
): PlatformAlert[] {
  const today = riyadhDay(now);
  const out: PlatformAlert[] = [];
  if (health) {
    for (const [resource, used, limit] of [
      ['db', health.db_bytes, health.db_limit],
      ['files', health.files_bytes, health.files_limit],
    ] as const) {
      const level = capacityLevel(used, limit);
      if (level !== 'ok') out.push({ kind: 'capacity', level, resource, ratio: used / limit });
    }
  }
  for (const c of companies) {
    if (c.open_support > 0)
      out.push({ kind: 'support', level: 'warning', companyId: c.id, count: c.open_support });
    if (c.status !== 'active') continue;
    const stage = contractStage(c.contract_ends, today, {
      autoSuspend: c.auto_suspend,
      graceDays: graceDaysFor(c.id),
    });
    if (stage?.kind === 'ended')
      out.push({ kind: 'contract_ended', level: 'critical', companyId: c.id, days: -stage.days });
    else if (stage?.kind === 'ending')
      out.push({
        kind: 'contract_ending',
        level: stage.step === 30 ? 'info' : stage.step === 7 ? 'warning' : 'critical',
        companyId: c.id,
        days: stage.days,
      });
    if (c.seat_limit !== null && c.seats_used >= c.seat_limit)
      out.push({
        kind: 'seats_full',
        level: 'warning',
        companyId: c.id,
        used: c.seats_used,
        limit: c.seat_limit,
      });
    if (c.managers === 0) out.push({ kind: 'no_manager', level: 'info', companyId: c.id });
    else if (isInactive(c.last_activity, c.created_at, now))
      out.push({ kind: 'inactive', level: 'info', companyId: c.id, since: c.last_activity });
  }
  return out.sort((a, b) => RANK[a.level] - RANK[b.level]);
}

export type CompanySort = 'name' | 'created' | 'activity' | 'contract' | 'seats';
export type CompanyFilter = 'all' | 'active' | 'suspended' | 'inactive' | 'ending';

/** البحث والتصفية والفرز في جدول الشركات (الاسم بأي لغة). */
export function selectCompanies<T extends PlatformCompanyRow>(
  rows: T[],
  opts: {
    query: string;
    filter: CompanyFilter;
    sort: CompanySort;
    desc: boolean;
    now: Date;
    nameOf: (row: T) => string;
  },
): T[] {
  const q = opts.query.trim().toLowerCase();
  const today = riyadhDay(opts.now);
  const keep = rows.filter((r) => {
    if (q && !opts.nameOf(r).toLowerCase().includes(q)) return false;
    switch (opts.filter) {
      case 'active':
      case 'suspended':
        return r.status === opts.filter;
      case 'inactive':
        return r.status === 'active' && isInactive(r.last_activity, r.created_at, opts.now);
      case 'ending':
        return r.contract_ends !== null && daysBetween(today, r.contract_ends) <= 30;
      default:
        return true;
    }
  });
  const key = (r: T): number | string => {
    switch (opts.sort) {
      case 'name':
        return opts.nameOf(r);
      case 'created':
        return r.created_at;
      case 'activity':
        return r.last_activity ?? '';
      case 'contract':
        // بلا تاريخ نهاية: آخر القائمة
        return r.contract_ends ?? '9999-12-31';
      case 'seats':
        return r.seat_limit ? r.seats_used / r.seat_limit : 0;
    }
  };
  return keep.sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    const c =
      typeof ka === 'number' && typeof kb === 'number'
        ? ka - kb
        : String(ka).localeCompare(String(kb), 'ar');
    return opts.desc ? -c : c;
  });
}

/** 1536 → "1.5 KB"؛ الوحدات أرقام لاتينية والنص من i18n. */
export function bytesParts(bytes: number): { value: number; unit: 'B' | 'KB' | 'MB' | 'GB' } {
  const units = ['B', 'KB', 'MB', 'GB'] as const;
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return { value: Math.round(v * 10) / 10, unit: units[i]! };
}
