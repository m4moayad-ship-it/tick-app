import type { StaffState, StatusEvent } from '@tick/domain';
import type { LocalizedText } from '@/demo/types';

/** الجهاز المشترك: رمز الجهاز يبقى في هذا الجهاز فقط، والقاعدة تحفظ بصمته. */
export const KIOSK_TOKEN_KEY = 'tick.kiosk.token';

export type KioskOp = 'roster' | 'open' | 'act' | 'close';
export type KioskAction = 'check_in' | 'check_out' | StatusEvent;
export const KIOSK_ACTIONS: readonly KioskAction[] = [
  'check_in',
  'check_out',
  'on_duty',
  'break',
  'off_site',
  'back',
];

export interface KioskRoster {
  kiosk: { name: string; locked_until: string | null };
  site: LocalizedText;
  company: { name: LocalizedText; is_demo: boolean };
  modules: { shifts: boolean; attendance: boolean };
  people: Array<{ user: string; name: LocalizedText; has_pin: boolean }>;
}

export interface KioskPerson {
  user: string;
  name: LocalizedText;
  state: StaffState;
  since: string | null;
  checked_in: boolean;
  break_minutes: number;
  break_enabled: boolean;
  overdue: boolean | null;
  can_check_in: boolean;
  can_check_out: boolean;
  next: StatusEvent[];
  points: Array<{
    name: LocalizedText;
    shift: { name: LocalizedText; starts: string; ends: string } | null;
  }>;
  tasks: Array<{ code: string; title: LocalizedText | string; status: string; due_at: string }>;
}

export type KioskOpen =
  | { ok: true; session: string; person: KioskPerson }
  | { ok: false; reason: 'kiosk_locked' | 'locked'; until: string }
  | { ok: false; reason: 'wrong_pin'; left: number }
  | { ok: false; reason: 'no_pin' | 'unknown' };

/** يستدعي مسار الخادم؛ الخطأ رمز نصي (kiosk_invalid، kiosk_session_expired، أو رمز من run.errors). */
export async function kioskCall<T>(
  body: Record<string, unknown>,
): Promise<{ data: T | null; error: string | null }> {
  try {
    const res = await fetch('/api/kiosk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
    });
    const json = (await res.json().catch(() => null)) as { data?: T; error?: string } | null;
    if (!res.ok || !json || json.error) return { data: null, error: json?.error ?? 'failed' };
    return { data: (json.data ?? null) as T | null, error: null };
  } catch {
    return { data: null, error: 'offline' };
  }
}
