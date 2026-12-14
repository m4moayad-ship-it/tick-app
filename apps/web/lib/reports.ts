'use client';

import type { LocalizedText } from '@/demo/types';
import { useSession } from '@/components/session-provider';
import { useDb } from '@/lib/use-db';

/** أعمدة اللوحة الحية (النظرة العامة ووضع غرفة العمليات) */
export const BOARD: Array<{ key: string; statuses: string[] }> = [
  { key: 'blocked', statuses: ['blocked'] },
  { key: 'checking', statuses: ['new', 'checking'] },
  { key: 'ready', statuses: ['ready'] },
  { key: 'inProgress', statuses: ['in_progress'] },
  { key: 'pendingApproval', statuses: ['pending_approval'] },
  { key: 'completed', statuses: ['completed'] },
];

/** حدود يوم الشركة (الرياض) كأوقات UTC للاستعلام */
export function dayBounds(day: string): [string, string] {
  const start = new Date(`${day}T00:00:00+03:00`);
  return [start.toISOString(), new Date(start.getTime() + 86_400_000).toISOString()];
}

/** اليوم بتوقيت الرياض مضافاً إليه أيام */
export function shiftDay(day: string, days: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export interface OpsSnapshot {
  day: string;
  total: number;
  completed: number;
  pending_approval: number;
  in_progress: number;
  blocked: number;
  ready: number;
  waiting: number;
  late: number;
  at_risk: number;
  started: number;
  on_time: number;
  flagged: number;
  overrides: number;
  shortages: number;
  shortage_list: Array<{
    id: string;
    qty: number;
    status: string;
    created_at: string;
    item: LocalizedText;
    unit_id: string;
    task_code: string;
    task_id: string;
  }>;
  low_stock: number;
  present: number;
  expected: number;
  escalations: number;
}

/** المؤشرات اللحظية لليوم (public.ops_snapshot) */
export function useOpsSnapshot(site: string | null) {
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  return useDb<OpsSnapshot>(
    co && `ops:${co}:${site ?? 'all'}`,
    (db) => db.rpc('ops_snapshot', { p_site: site ?? undefined }) as never,
  );
}

export interface Compliance {
  days: Array<{ day: string; due: number; completed: number; started: number; on_time: number }>;
  due: number;
  completed: number;
  started: number;
  on_time: number;
}
export interface Delays {
  started: number;
  late: number;
  avg_late_min: number | null;
  not_started_overdue: number;
  buckets: Record<'on_time' | 'm15' | 'm30' | 'm60' | 'over60', number>;
  templates: Array<{ name: LocalizedText; tasks: number; avg_late_min: number }>;
}
export interface Blockage {
  episodes: number;
  tasks: number;
  hours: number;
  reasons: Array<{ reason: string; tasks: number; hours: number }>;
}
export interface Overrides {
  total: number;
  reasons: Record<string, number>;
  people: Array<{
    user_id: string | null;
    name: LocalizedText | null;
    total: number;
    completed: number;
    reasons: Record<string, number>;
  }>;
}
export interface Consumption {
  items: Array<{ id: string; name: LocalizedText; unit_id: string; used: number; damaged: number }>;
  damage_reasons: Record<string, number>;
}
export interface AttendanceReport {
  checkins: number;
  late: number;
  absences: number;
  people: Array<{
    user_id: string;
    name: LocalizedText | null;
    days: number;
    late_days: number;
    late_minutes: number;
    early_minutes: number;
    flagged: number;
    absences: number;
  }>;
}
export interface OutOfRange {
  total: number;
  fields: Array<{ label: LocalizedText | null; unit: string | null; n: number }>;
  rows: Array<{
    task_id: string;
    code: string;
    task_title: LocalizedText;
    step_title: LocalizedText;
    done_at: string;
    field: string;
    label: LocalizedText | null;
    unit: string | null;
    min: number | null;
    max: number | null;
    value: unknown;
  }>;
}
export interface Roi {
  shortages_resolved: number;
  avg_resolve_hours: number | null;
  avoided_hours: number;
  protected_tasks: number;
  saved_tasks: number;
  shortages_open: number;
  before: { from: string | null; started: number; on_time: number };
  after: { from: string; started: number; on_time: number };
}
export interface CustomReport {
  entity: 'site' | 'person' | 'item';
  groups: Array<{
    value: string;
    entities: number;
    tasks?: number;
    completed?: number;
    on_time?: number;
    late_minutes?: number;
    used_moves?: number;
    damaged_moves?: number;
  }>;
}

export type ReportKind =
  | 'compliance'
  | 'delays'
  | 'blockage'
  | 'overrides'
  | 'consumption'
  | 'attendance'
  | 'out_of_range'
  | 'roi';

/** تقرير لفترة (من/إلى بتوقيت الشركة) وموقع اختياري */
/** enabled=false (وحدته مطفأة): لا يُستدعى التقرير أصلاً لأن القاعدة ترفضه. */
export function useReport<T>(
  kind: ReportKind,
  from: string,
  to: string,
  site: string | null,
  enabled = true,
) {
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  return useDb<T>(
    enabled && co ? `report:${kind}:${co}:${from}:${to}:${site ?? 'all'}` : null,
    (db) =>
      (
        db.rpc as unknown as (
          f: string,
          a: object,
        ) => PromiseLike<{ data: T | null; error: { message: string } | null }>
      )(`report_${kind}`, {
        p_from: from,
        p_to: to,
        p_site: site ?? undefined,
      }),
  );
}
