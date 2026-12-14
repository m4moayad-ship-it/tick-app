'use client';

import type { Tables } from '@tick/db-types';
import type { Locale } from '@tick/i18n';
import { parseRrule, WEEKDAYS, type CalendarExceptionLike } from '@tick/domain';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { useSession } from '@/components/session-provider';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useFmt } from '@/lib/format';
import { useDb } from '@/lib/use-db';

export type Schedule = Tables<'schedules'>;
export type Shift = Tables<'shifts'> & {
  shift_members: Array<Pick<Tables<'shift_members'>, 'user_id'>>;
};
export type CalendarRow = Tables<'calendars'> & {
  calendar_exceptions: Tables<'calendar_exceptions'>[];
};
export type WeekSlot = {
  schedule_id: string;
  day: string;
  at: string;
  occurrence_at: string;
  size: number;
  skipped_by: string | null;
  task_id: string | null;
  task_status: string | null;
};
export type Notification = Tables<'notifications'>;

export interface PrecheckItem {
  item_id: string;
  required: number;
  available: number;
  shortfall: number;
  main_available: number;
}
export interface PrecheckTask {
  id: string;
  code: string;
  title: Record<string, string>;
  due_at: string;
  size: number;
  state: 'ready' | 'blocked' | 'checking' | string;
  missing: Array<{
    kind: string;
    reason: string;
    item_id: string | null;
    shortage: number | null;
    asset_kind: string | null;
    label: Record<string, string> | null;
  }>;
}
export interface Precheck {
  day: string;
  tasks: number;
  blocked: number;
  items: PrecheckItem[];
  task_list: PrecheckTask[];
  ran_at: string | null;
}

/** اليوم بتوقيت الرياض (YYYY-MM-DD) */
export function riyadhToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(now);
}

export function useSchedules(site: string | null) {
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  return useDb<Schedule[]>(co && site && `schedules:${site}`, (db) =>
    db.from('schedules').select('*').eq('site_id', site!).eq('active', true).order('created_at'),
  );
}

export function useShifts(site: string | null) {
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  return useDb<Shift[]>(
    co && site && `shifts:${site}`,
    (db) =>
      db
        .from('shifts')
        .select('*, shift_members(user_id)')
        .eq('site_id', site!)
        .order('starts') as never,
  );
}

export function useCalendars() {
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  return useDb<CalendarRow[]>(
    co && `calendars:${co}`,
    (db) =>
      db
        .from('calendars')
        .select('*, calendar_exceptions(*)')
        .eq('company_id', co!)
        .order('created_at') as never,
  );
}

export function useWeek(site: string | null, from: string, days = 7) {
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  return useDb<WeekSlot[]>(
    co && site && `week:${site}:${from}:${days}`,
    (db) => db.rpc('schedule_week', { p_site: site!, p_from: from, p_days: days }) as never,
  );
}

export function usePrecheck(site: string | null) {
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  return useDb<Precheck>(
    co && site && `precheck:${site}`,
    (db) => db.rpc('precheck_tomorrow', { p_site: site! }) as never,
  );
}

/** استثناءات تقاويم جدول بصيغة الدومين (للمعاينة قبل الحفظ) */
export function exceptionsFor(
  calendars: CalendarRow[] | null,
  ids: string[],
): CalendarExceptionLike[] {
  return (calendars ?? [])
    .filter((c) => ids.includes(c.id))
    .flatMap((c) =>
      c.calendar_exceptions.map((e) => ({
        id: e.id,
        startsOn: e.starts_on,
        endsOn: e.ends_on,
        fromTime: e.from_time,
        toTime: e.to_time,
        action: e.action as CalendarExceptionLike['action'],
        times: e.times,
        sizeFactor: e.size_factor,
        createdAt: e.created_at,
      })),
    );
}

/** ملخص مقروء للتكرار: "كل أحد وثلاثاء 6:00 ص"، "أول جمعة من كل شهر"، "كل يومين" */
export function useRecurrenceText() {
  const t = useTranslations('console.schedules.rule');
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const weekday = (i: number, style: 'long' | 'short' = 'long') =>
    new Intl.DateTimeFormat(locale, { weekday: style, timeZone: 'UTC' }).format(
      new Date(Date.UTC(2026, 10, 15 + i)),
    );
  const time = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    return fmt.time(new Date(Date.UTC(2026, 0, 1, (h ?? 0) - 3, m ?? 0)).toISOString());
  };
  const list = (xs: string[]) => new Intl.ListFormat(locale, { type: 'conjunction' }).format(xs);
  return (rrule: string, times: string[]) => {
    const r = parseRrule(rrule);
    const at = list(times.map((x) => time(x.slice(0, 5))));
    if (!r) return at;
    const codes = (r.byDay ?? []).map((d) => d.slice(-2));
    const days = (r.byDay ?? [])
      .filter((d) => d.length === 2)
      .map((d) => weekday(WEEKDAYS.indexOf(d as never)));
    let head: string;
    if (r.freq === 'DAILY') {
      head = r.interval > 1 ? t('everyNDays', { n: r.interval }) : t('daily');
    } else if (r.freq === 'WEEKLY') {
      if (codes.length === 7) head = t('daily');
      else if (codes.length === 6)
        head = t('dailyExcept', { day: weekday(WEEKDAYS.findIndex((w) => !codes.includes(w))) });
      else
        head =
          r.interval > 1
            ? t('everyNWeeksOn', { n: r.interval, days: list(days) })
            : t('weeklyOn', { days: list(days) });
    } else {
      const ordinal = (r.byDay ?? []).find((d) => d.length > 2);
      if (ordinal) {
        const n = Number(ordinal.slice(0, -2));
        head = t('monthlyNth', {
          nth: t(`nth.${String(n) as '1' | '-1'}`),
          day: weekday(WEEKDAYS.indexOf(ordinal.slice(-2) as never)),
          n: r.interval,
        });
      } else if (r.byMonthDay?.[0] === -1) {
        head = t('monthlyLast', { n: r.interval });
      } else {
        head = t('monthlyOn', { day: r.byMonthDay?.[0] ?? '', n: r.interval });
      }
    }
    return t('withTime', { rule: head, time: at });
  };
}

/** إشعاراتي (لحظياً) */
export function useNotifications() {
  const { session } = useSession();
  const me = session?.claims.sub ?? null;
  const co = session?.company?.id ?? null;
  const q = useDb<Notification[]>(co && me && `notifications:${me}:${co}`, (db) =>
    db
      .from('notifications')
      .select('*')
      .eq('user_id', me!)
      .order('created_at', { ascending: false })
      .limit(30),
  );
  const ref = useRef(q.reload);
  useEffect(() => {
    ref.current = q.reload;
  });
  useEffect(() => {
    if (!me) return;
    const db = supabaseBrowser();
    const channel = db
      .channel(`notifications:${me}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${me}` },
        () => ref.current(),
      )
      .subscribe();
    return () => {
      void db.removeChannel(channel);
    };
  }, [me]);
  return q;
}
