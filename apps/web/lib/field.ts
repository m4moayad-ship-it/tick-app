'use client';

import type {
  AttendanceMethods,
  ConfirmMethod,
  Coverage,
  RequestKind,
  RequestStatus,
  ReturnConfirmMode,
  StaffState,
  StatusEvent,
} from '@tick/domain';
import { useEffect, useId, useRef } from 'react';
import { useSession } from '@/components/session-provider';
import type { LocalizedText } from '@/demo/types';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useDb } from '@/lib/use-db';

/** التشغيل الميداني: أنواع ردود القاعدة والتحديث المباشر. */

export type ShiftRef = { id?: string; name: LocalizedText; starts: string; ends: string } | null;
export type AssignmentKind = 'regular' | 'cover' | 'reserve' | 'temp';

export interface BoardPerson {
  assignment: string;
  user: string | null;
  name: LocalizedText | string;
  kind: AssignmentKind;
  shift: ShiftRef;
  active_now: boolean;
  state: StaffState | 'temp';
  since: string | null;
  checked_in: boolean;
  overdue: boolean | null;
}

export interface BoardPoint {
  id: string;
  name: LocalizedText;
  min_staff: number;
  lat: number | null;
  lng: number | null;
  people: BoardPerson[];
}

export interface FreePerson {
  user: string;
  name: LocalizedText;
  role: string;
  state: StaffState;
  since: string | null;
  checked_in: boolean;
  on_leave: boolean;
  overdue: boolean | null;
}

export interface Board {
  day: string;
  now: string;
  today: boolean;
  break_minutes: number;
  attendance_on: boolean;
  points: BoardPoint[];
  shifts: Array<{ id: string; name: LocalizedText; starts: string; ends: string }>;
  free: FreePerson[];
  covers: Array<{
    id: string;
    point: string;
    user: string;
    name: LocalizedText;
    status: 'pending' | 'accepted' | 'declined' | 'cancelled';
    shift: string | null;
    created_at: string;
  }>;
  handovers: Array<{
    id: string;
    point: string;
    from: string;
    from_name: LocalizedText;
    pending: string;
    issues: string;
    created_at: string;
    received_name: LocalizedText | null;
    received_at: string | null;
  }>;
  requests: StaffRequestRow[];
  break_enabled: boolean;
  return_confirm: ReturnConfirmMode;
  confirm_by: ConfirmMethod;
  qr: boolean;
  returns: PendingReturn[];
}

export interface PendingReturn {
  id: string;
  user: string;
  name: LocalizedText;
  requested_at: string;
  mode: Exclude<ReturnConfirmMode, 'none'>;
  method: ConfirmMethod;
}

export interface StaffRequestRow {
  id: string;
  user?: string;
  name?: LocalizedText;
  kind: RequestKind;
  from_day: string;
  to_day: string;
  from_time: string | null;
  to_time: string | null;
  swap_with?: string | null;
  swap_name: LocalizedText | null;
  reason: string;
  status: RequestStatus;
  decision_note?: string | null;
  created_at: string;
}

export interface MyDay {
  day: string;
  site: string;
  now: string;
  break_minutes: number;
  attendance_on: boolean;
  state: StaffState;
  since: string | null;
  checked_in: boolean;
  overdue: boolean | null;
  can_manage: boolean;
  has_pin: boolean;
  assignments: Array<{
    id: string;
    kind: AssignmentKind;
    point: { id: string; name: LocalizedText; lat: number | null; lng: number | null };
    shift: ShiftRef;
    active_now: boolean;
    mates: Array<LocalizedText | string>;
  }>;
  handovers_in: Array<{
    id: string;
    point: string;
    point_name: LocalizedText;
    from_name: LocalizedText;
    pending: string;
    issues: string;
    created_at: string;
  }>;
  handovers_out: Array<{
    id: string;
    point: string;
    pending: string;
    issues: string;
    created_at: string;
    received_name: LocalizedText | null;
    received_at: string | null;
  }>;
  covers: Array<{
    id: string;
    point_name: LocalizedText;
    day: string;
    note: string | null;
    shift: ShiftRef;
    from_name: LocalizedText;
  }>;
  requests: StaffRequestRow[];
  peer_requests: Array<{ id: string; from_day: string; name: LocalizedText; reason: string }>;
  colleagues: Array<{ user: string; name: LocalizedText }>;
  break_enabled: boolean;
  return_confirm: ReturnConfirmMode;
  confirm_by: ConfirmMethod;
  methods: AttendanceMethods;
  pending_return: {
    id: string;
    requested_at: string;
    mode: Exclude<ReturnConfirmMode, 'none'>;
    method: ConfirmMethod;
  } | null;
  confirm_requests: Array<{ id: string; name: LocalizedText; requested_at: string }>;
  can_scan_return: boolean;
}

export interface FieldMap {
  day: string;
  site: {
    id: string;
    name: LocalizedText;
    lat: number | null;
    lng: number | null;
    radius_m: number;
  };
  boundary: Array<{ lat: number; lng: number }>;
  shifts_on: boolean;
  attendance_on: boolean;
  points: BoardPoint[];
  attendance: Array<{
    id: string;
    user: string;
    name: LocalizedText;
    source: 'device' | 'correction' | 'kiosk' | 'qr';
    flags: string[];
    review: string;
    in: {
      at: string;
      lat: number | null;
      lng: number | null;
      distance_m: number | null;
      outside: boolean;
    };
    out: {
      at: string;
      lat: number | null;
      lng: number | null;
      distance_m: number | null;
      outside: boolean;
    } | null;
  }>;
}

export const STATUS_ORDER: StatusEvent[] = ['on_duty', 'break', 'off_site', 'back'];

/** اسم الشخص: كائن مترجم أو اسم مؤقت نصي. */
export function personName(
  name: LocalizedText | string | null | undefined,
  lt: (x: LocalizedText) => string,
) {
  if (!name) return '';
  return typeof name === 'string' ? name : lt(name);
}

/** يعيد التحميل عند أي تغيير في جداول التشغيل الميداني للشركة (والمؤقتات تتحدث كل 30 ثانية). */
export function useFieldLive(reload: () => void, tables: string[]) {
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  const ref = useRef(reload);
  useEffect(() => {
    ref.current = reload;
  });
  const uid = useId();
  const key = tables.join(',');
  useEffect(() => {
    if (!co) return;
    const db = supabaseBrowser();
    let channel = db.channel(`field:${co}:${uid}`);
    for (const table of key.split(',')) {
      channel = channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table, filter: `company_id=eq.${co}` },
        () => ref.current(),
      );
    }
    channel.subscribe();
    const poll = setInterval(() => ref.current(), 60_000);
    return () => {
      clearInterval(poll);
      void db.removeChannel(channel);
    };
  }, [co, uid, key]);
}

export function useBoard(site: string | null, day: string | null) {
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  const board = useDb<Board>(
    co && site && `field-board:${site}:${day ?? 'today'}`,
    (db) => db.rpc('field_board', { p_site: site!, p_day: day ?? undefined }) as never,
  );
  useFieldLive(board.reload, [
    'staff_status',
    'point_assignments',
    'cover_requests',
    'shift_handovers',
    'staff_requests',
    'attendance',
    'return_confirmations',
  ]);
  return board;
}

/** حالة النقطة من الحاضرين (مرآة pointCoverage في @tick/domain تُستعمل مباشرة في الواجهة) */
export type { Coverage };

/** وقت مناوبة "07:00:00" بصيغة الواجهة (12 ساعة، أرقام لاتينية). */
export function clockText(fmtTime: (iso: string) => string, t: string): string {
  return fmtTime(`1970-01-02T${t.slice(0, 5)}:00+03:00`);
}

/** عدّاد بالدقائق والثواني (أرقام لاتينية دائماً). */
export function timerText(totalS: number): string {
  const s = Math.abs(totalS);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(h ? 2 : 1, '0');
  return `${h ? `${h}:` : ''}${mm}:${String(sec).padStart(2, '0')}`;
}
