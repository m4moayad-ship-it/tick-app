'use client';

import type { Locale } from '@tick/i18n';
import {
  AlarmClock,
  Bell,
  CalendarX2,
  Coffee,
  Handshake,
  LifeBuoy,
  Megaphone,
  MessageSquareText,
  AtSign,
  FileBarChart,
  OctagonX,
  Repeat,
  ClipboardList,
  ClipboardPen,
  MapPinCheck,
  ShieldAlert,
  UserCheck,
  UserX,
  type LucideIcon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Illustration } from '@/components/illustrations';
import { Dialog } from '@/components/ui/dialog';
import { Counter, StateMessage } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { useFmt, useNow } from '@/lib/format';
import { useNotifications, type Notification } from '@/lib/scheduling';
import { rpc } from '@/lib/tasks';

const ICON: Record<string, LucideIcon> = {
  escalation: AlarmClock,
  precheck: ClipboardList,
  schedule_failed: CalendarX2,
  nobody_on_shift: UserX,
  attendance_review: ShieldAlert,
  attendance_request: ClipboardPen,
  attendance_decided: MapPinCheck,
  absent: UserX,
  break_over: Coffee,
  point_empty: OctagonX,
  cover_request: LifeBuoy,
  cover_answered: LifeBuoy,
  handover: Handshake,
  field_request: ClipboardPen,
  field_request_decided: ClipboardPen,
  swap_request: Repeat,
  return_confirm: UserCheck,
  return_decided: UserCheck,
  mention: AtSign,
  task_comment: MessageSquareText,
  task_delay: AlarmClock,
  announcement: Megaphone,
  daily_report: FileBarChart,
};

// التشغيل الميداني: ما يخص الموظف يفتح دوامي، وما يخص المشرف يفتح اللوحة
const FIELD_WORKER = new Set([
  'cover_request',
  'handover',
  'field_request_decided',
  'swap_request',
  'return_decided',
]);
const FIELD_MANAGER = new Set(['point_empty', 'cover_answered', 'field_request']);

type Data = {
  level?: number;
  reason?: string;
  code?: string;
  title?: LocalizedText;
  after_minutes?: number;
  day?: string;
  tasks?: number;
  blocked?: number;
  short_items?: number;
  at?: string;
  name?: LocalizedText;
  shift?: LocalizedText;
  starts_at?: string;
  kind?: string;
  approved?: boolean;
  role?: LocalizedText;
  // التشغيل الميداني: point نص مترجم إلا في point_empty (معرّف)
  point?: LocalizedText | string;
  from?: LocalizedText | string;
  minutes?: number;
  self?: boolean;
  accepted?: boolean;
  mode?: string;
  by?: LocalizedText;
  // التواصل
  reminder?: boolean;
  completed?: number;
  due?: number;
  urgent?: boolean;
};

/** الإشعارات داخل التطبيق (المرحلة 7؛ الإرسال للجوال في المرحلة 8). النص يُبنى هنا من النوع والبيانات */
export function NotificationBell({ surface }: { surface: 'console' | 'field' }) {
  const t = useTranslations('notify');
  const tc = useTranslations('comms');
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const now = useNow();
  const list = useNotifications();
  const [open, setOpen] = useState(false);
  const unread = (list.data ?? []).filter((n) => !n.read_at).length;

  const L = (x: LocalizedText | string | undefined) =>
    !x ? '' : typeof x === 'string' ? x : lt(x, locale);
  const text = (n: Notification) => {
    const d = n.data as Data;
    const title = !d.title ? '' : typeof d.title === 'string' ? d.title : lt(d.title, locale);
    switch (n.kind) {
      case 'escalation':
        return t('escalation', {
          level: d.level ?? 1,
          code: d.code ?? '',
          title,
          reason: d.reason ?? 'overdue',
          minutes: d.after_minutes ?? 0,
        });
      case 'precheck':
        return t('precheck', {
          day: d.day ? fmt.date(`${d.day}T09:00:00Z`) : '',
          tasks: d.tasks ?? 0,
          blocked: d.blocked ?? 0,
          short: d.short_items ?? 0,
        });
      case 'schedule_failed':
        return t('scheduleFailed', { title, at: d.at ? fmt.time(d.at) : '' });
      case 'attendance_review':
        return t('attendanceReview', { name: d.name ? lt(d.name, locale) : '' });
      case 'attendance_request':
        return t('attendanceRequest', {
          name: d.name ? lt(d.name, locale) : '',
          kind: d.kind ?? 'missed_check_in',
        });
      case 'attendance_decided':
        return t('attendanceDecided', {
          approved: String(Boolean(d.approved)),
          kind: d.kind ?? 'missed_check_in',
        });
      case 'absent':
        return t('absent', {
          name: d.name ? lt(d.name, locale) : '',
          shift: d.shift ? lt(d.shift, locale) : '',
          time: d.starts_at ? fmt.time(d.starts_at) : '',
        });
      case 'join_request':
        return t('joinRequest', { name: d.name ? lt(d.name, locale) : '' });
      case 'role_changed':
        return t('roleChanged', { role: d.role ? lt(d.role, locale) : '' });
      case 'break_over':
        return t('breakOver', {
          self: String(Boolean(d.self)),
          minutes: d.minutes ?? 0,
          name: L(d.name),
        });
      case 'point_empty':
        return t('pointEmpty', { name: L(d.name) });
      case 'cover_request':
        return t('coverRequest', { from: L(d.from), point: L(d.point) });
      case 'cover_answered':
        return t('coverAnswered', {
          name: L(d.name),
          accepted: String(Boolean(d.accepted)),
          point: L(d.point),
        });
      case 'handover':
        return t('handover', { from: L(d.from), point: L(d.point) });
      case 'field_request':
        return t('fieldRequest', { kind: d.kind ?? 'leave', name: L(d.name) });
      case 'field_request_decided':
        return t('fieldRequestDecided', {
          approved: String(Boolean(d.approved)),
          kind: d.kind ?? 'leave',
        });
      case 'swap_request':
        return t('swapRequest', {
          name: L(d.name),
          day: d.day ? fmt.date(`${d.day}T09:00:00Z`) : '',
        });
      case 'return_confirm':
        return t('returnConfirm', { name: L(d.name) });
      case 'return_decided':
        return t('returnDecided', { accepted: String(Boolean(d.accepted)), by: L(d.by) });
      case 'mention':
        return t('mention', { name: L(d.name), code: d.code ?? '', title });
      case 'task_comment':
        return t('taskComment', { name: L(d.name), code: d.code ?? '', title });
      case 'task_delay':
        return t('taskDelay', {
          name: L(d.name),
          code: d.code ?? '',
          reason: d.reason ? tc(`reasons.${d.reason as 'other'}`) : '',
        });
      case 'announcement':
        return t('announcement', { reminder: String(Boolean(d.reminder)), title });
      case 'daily_report':
        return t('dailyReport', {
          day: d.day ? fmt.date(`${d.day}T09:00:00Z`) : '',
          completed: d.completed ?? 0,
          due: d.due ?? 0,
        });
      default:
        return t('nobodyOnShift', { code: d.code ?? '', title });
    }
  };
  const href = (n: Notification) =>
    n.kind === 'announcement'
      ? surface === 'console'
        ? '/console/announcements'
        : '/m/announcements'
      : n.kind === 'daily_report'
        ? `/console/reports/daily?day=${(n.data as Data).day ?? ''}`
        : n.kind === 'precheck'
          ? '/m/requests'
          : n.kind === 'schedule_failed'
            ? '/console/schedules'
            : n.kind === 'join_request'
              ? surface === 'console'
                ? '/console/people'
                : '/m/team'
              : FIELD_WORKER.has(n.kind) ||
                  (n.kind === 'break_over' && (n.data as Data).self) ||
                  (n.kind === 'return_confirm' && (n.data as Data).mode === 'peer')
                ? '/m/shift'
                : FIELD_MANAGER.has(n.kind) ||
                    n.kind === 'break_over' ||
                    n.kind === 'return_confirm'
                  ? surface === 'console'
                    ? '/console/field'
                    : '/m/field'
                  : n.kind === 'attendance_decided'
                    ? '/m/attendance'
                    : n.kind.startsWith('attendance_') || n.kind === 'absent'
                      ? '/console/attendance'
                      : n.task_id
                        ? surface === 'console'
                          ? `/console/tasks?task=${n.task_id}`
                          : `/m/tasks/${n.task_id}`
                        : null;

  async function show() {
    setOpen(true);
    if (unread > 0) {
      await rpc('notifications_mark_read', { p_ids: null });
      list.reload();
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={show}
        aria-label={t('label', { count: unread })}
        className={cn(
          'relative inline-flex items-center justify-center rounded-lg text-text-secondary hover:bg-bg',
          surface === 'console' ? 'size-touch-console' : 'size-touch-min',
        )}
      >
        <Bell aria-hidden size={22} />
        {unread > 0 && (
          <span className="absolute -top-0.5 end-0">
            <Counter value={unread} tone="danger" />
          </span>
        )}
      </button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        variant="sheet"
        title={t('title')}
        closeLabel={t('close')}
      >
        {(list.data ?? []).length === 0 ? (
          <StateMessage
            illustration={<Illustration name="notifications" />}
            title={t('empty')}
            body={t('emptyBody')}
          />
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {list.data!.map((n) => {
              const Icon = ICON[n.kind] ?? Bell;
              const to = href(n);
              const body = (
                <span className="flex items-start gap-3 py-3">
                  <Icon
                    aria-hidden
                    size={22}
                    className={cn(
                      'mt-0.5 shrink-0',
                      n.kind === 'escalation' || n.kind === 'nobody_on_shift' || n.kind === 'absent'
                        ? 'text-status-blocked'
                        : 'text-status-checking',
                    )}
                  />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className={cn('text-body', !n.read_at && 'font-semibold')}>
                      {text(n)}
                    </span>
                    <span className="text-caption text-text-secondary">
                      {fmt.ago(n.created_at, now)}
                    </span>
                  </span>
                </span>
              );
              return (
                <li key={n.id}>
                  {to ? (
                    <Link
                      href={to}
                      onClick={() => setOpen(false)}
                      className="block rounded-lg hover:bg-bg"
                    >
                      {body}
                    </Link>
                  ) : (
                    body
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Dialog>
    </>
  );
}
