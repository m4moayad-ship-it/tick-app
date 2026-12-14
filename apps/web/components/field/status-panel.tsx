'use client';

import {
  breakRemainingS,
  nextStaffStatuses,
  type StaffState,
  type StatusEvent,
} from '@tick/domain';
import {
  AlarmClock,
  Coffee,
  Footprints,
  LogIn,
  Undo2,
  UserCheck,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState, type ReactNode } from 'react';
import { StaffStateBadge } from '@/components/field/staff-state';
import { Button } from '@/components/ui/button';
import { InlineAlert } from '@/components/ui/primitives';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { timerText } from '@/lib/field';
import { useFmt, useNow } from '@/lib/format';
import { haptic } from '@/lib/haptics';

export const STATUS_ICON: Record<StatusEvent, LucideIcon> = {
  on_duty: UserCheck,
  break: Coffee,
  off_site: Footprints,
  back: Undo2,
};

/**
 * الحالة بضغطة: الحالة الآن + عدّاد الاستراحة + الأزرار المتاحة فقط.
 * يُستعمل في "دوامي" وفي الكشك. التجاوز أحمر بأيقونة ونص، والاهتزاز له مرادف بصري.
 */
export function StatusPanel({
  state,
  since,
  checkedIn,
  attendanceOn,
  breakMinutes,
  onSet,
  showCheckInLink = true,
  big,
  breakEnabled = true,
  pending,
}: {
  state: StaffState;
  since: string | null;
  checkedIn: boolean;
  attendanceOn: boolean;
  breakMinutes: number;
  /** 'pending' = "رجعت" ينتظر تأكيد المشرف أو زميل */
  onSet: (e: StatusEvent) => Promise<boolean | 'pending'>;
  showCheckInLink?: boolean;
  big?: boolean;
  breakEnabled?: boolean;
  /** طلب تأكيد الرجوع المنتظر: يحل محل الأزرار، ولا إنذار تجاوز وهو ينتظر */
  pending?: ReactNode;
}) {
  const t = useTranslations('field');
  const fmt = useFmt();
  const now = useNow(state === 'break' ? 1000 : 30_000);
  const [busy, setBusy] = useState<StatusEvent | null>(null);
  const [saved, setSaved] = useState<StaffState | null>(null);
  const next = pending ? [] : nextStaffStatuses(state, { attendanceOn, checkedIn, breakEnabled });
  const left =
    state === 'break' && since ? breakRemainingS(new Date(since), breakMinutes, now) : null;
  const overdue = !pending && left !== null && left < 0;

  // تنبيه لحظة التجاوز: اهتزاز + الشريط الأحمر
  useEffect(() => {
    if (overdue) haptic('warning');
  }, [overdue]);

  useEffect(() => {
    if (!saved) return;
    const id = setTimeout(() => setSaved(null), 4000);
    return () => clearTimeout(id);
  }, [saved]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <StaffStateBadge state={state} overdue={overdue} />
        {since && state !== 'none' && (
          <span className="text-label text-text-secondary">
            {t('since', { time: fmt.time(since) })}
          </span>
        )}
      </div>
      {left !== null && (
        <div
          role={overdue ? 'alert' : 'timer'}
          aria-live="off"
          className={cn(
            'flex items-center gap-3 rounded-xl p-4',
            overdue
              ? 'bg-status-blocked-subtle text-status-blocked'
              : 'bg-status-checking-subtle text-status-checking',
          )}
        >
          {overdue ? <AlarmClock aria-hidden size={28} /> : <Coffee aria-hidden size={28} />}
          <div className="flex flex-col">
            <p className="text-h2 font-bold tabular-nums" lang="en" dir="ltr">
              {timerText(left)}
            </p>
            <p className="text-label font-semibold">
              {overdue
                ? t('breakOver', { time: fmt.duration(-left / 60) })
                : t('breakLeft', { time: fmt.duration(left / 60) })}
            </p>
            {overdue && <p className="text-body text-text">{t('breakOverHint')}</p>}
          </div>
        </div>
      )}
      {attendanceOn && !checkedIn && (state === 'none' || state === 'left') && (
        <InlineAlert
          tone="info"
          icon={LogIn}
          title={t('checkInFirst')}
          action={
            showCheckInLink && (
              <Link href="/m/attendance" className="text-label font-bold text-primary underline">
                {t('goCheckIn')}
              </Link>
            )
          }
        />
      )}
      {pending}
      {next.length > 0 && (
        <div className={cn('grid gap-3', next.length > 1 && 'sm:grid-cols-2')}>
          {next.map((e) => (
            <Button
              key={e}
              size={big ? 'primary' : 'field'}
              variant={e === 'back' || e === 'on_duty' ? 'primary' : 'secondary'}
              icon={STATUS_ICON[e]}
              loading={busy === e}
              disabled={busy !== null}
              fullWidth
              onClick={async () => {
                setBusy(e);
                haptic('tap');
                const ok = await onSet(e);
                setBusy(null);
                if (ok === 'pending') haptic('tap');
                else if (ok) {
                  haptic('success');
                  setSaved(e === 'back' ? 'on_duty' : e);
                } else haptic('error');
              }}
            >
              <span className="flex flex-col items-start">
                <span>{t(`action.${e}`)}</span>
                <span className="text-caption font-normal opacity-80">
                  {t(`actionHint.${e}`, { minutes: breakMinutes })}
                </span>
              </span>
            </Button>
          ))}
        </div>
      )}
      <p role="status" className="min-h-6 text-label font-semibold text-status-ready">
        {saved && t('saved', { state: t(`state.${saved}`) })}
      </p>
    </div>
  );
}
