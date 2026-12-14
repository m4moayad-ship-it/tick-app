'use client';

import { compliance, performanceLevel } from '@tick/domain';
import {
  Award,
  CalendarCheck,
  ChevronLeft,
  CircleCheck,
  Clock,
  Gauge,
  RotateCcw,
  RotateCw,
  ThumbsUp,
  TrendingUp,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ChipGroup } from '@/components/ui/forms';
import { Card, InlineAlert, SectionTitle, Skeleton } from '@/components/ui/primitives';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { usePerformance, type Performance } from '@/lib/comms';

type Level = ReturnType<typeof performanceLevel>;

/** المستوى دائماً لون + أيقونة + نص */
const LEVEL: Record<Level, { icon: LucideIcon; tone: string; bg: string }> = {
  great: { icon: Award, tone: 'text-status-ready', bg: 'bg-status-ready-subtle' },
  good: { icon: ThumbsUp, tone: 'text-status-in-progress', bg: 'bg-status-in-progress-subtle' },
  improve: { icon: TrendingUp, tone: 'text-status-late', bg: 'bg-status-late-subtle' },
  none: { icon: Gauge, tone: 'text-text-secondary', bg: 'bg-bg' },
};

function LevelBadge({ level }: { level: Level }) {
  const t = useTranslations('comms.me.levels');
  const l = LEVEL[level];
  const Icon = l.icon;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-label font-bold',
        l.tone,
        l.bg,
      )}
    >
      <Icon aria-hidden size={18} />
      {t(level)}
    </span>
  );
}

/** بطاقة مختصرة أعلى "مهامي": الالتزام في آخر 7 أيام ورابط "بطاقة أدائي" */
export function PerformanceShortCard() {
  const t = useTranslations('comms.me');
  const perf = usePerformance(7);
  if (!perf.data) return null;
  const c = compliance(perf.data);
  const level = performanceLevel(c);
  const l = LEVEL[level];
  const Icon = l.icon;
  return (
    <Link
      href="/m/performance"
      className="flex min-h-touch-min items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3"
    >
      <span
        className={cn('inline-flex size-10 items-center justify-center rounded-full', l.bg, l.tone)}
      >
        <Icon aria-hidden size={22} />
      </span>
      <span className="flex flex-1 flex-col">
        <span className="text-label font-bold">{t('open')}</span>
        <span className="text-caption text-text-secondary">
          {c === null ? t('shortNone') : t('short', { pct: c })}
        </span>
      </span>
      <ChevronLeft aria-hidden size={20} className="text-text-secondary ltr:rotate-180" />
    </Link>
  );
}

function Stat({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <Card className="flex flex-col gap-1 p-4">
      <span className="inline-flex items-center gap-1.5 text-label text-text-secondary">
        <Icon aria-hidden size={18} />
        {label}
      </span>
      <span className="text-h2 font-bold tabular-nums">{value}</span>
      {hint && <span className="text-caption text-text-secondary">{hint}</span>}
    </Card>
  );
}

function DayBars({ days }: { days: Performance['days'] }) {
  const t = useTranslations('comms.me');
  const locale = useLocale();
  const dayFmt = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  const max = Math.max(1, ...days.map((d) => d.due));
  return (
    <ul className="flex flex-col gap-2" aria-label={t('daysChart')}>
      {days.map((d) => {
        const full = d.due > 0 && d.completed >= d.due;
        return (
          <li key={d.day} className="flex items-center gap-3">
            <span className="w-20 shrink-0 text-caption text-text-secondary">
              {dayFmt.format(new Date(`${d.day}T12:00:00Z`))}
            </span>
            <span className="relative h-3 flex-1 overflow-hidden rounded-full bg-bg">
              <span
                className="absolute inset-y-0 start-0 rounded-full bg-border-strong"
                style={{ width: `${(d.due / max) * 100}%` }}
              />
              <span
                className={cn(
                  'absolute inset-y-0 start-0 rounded-full',
                  full ? 'bg-status-ready' : 'bg-primary',
                )}
                style={{ width: `${(d.completed / max) * 100}%` }}
              />
            </span>
            <span className="inline-flex w-16 shrink-0 items-center justify-end gap-1 text-caption font-semibold tabular-nums">
              {full && <CircleCheck aria-hidden size={14} className="text-status-ready" />}
              {t('dayDone', { done: d.completed, due: d.due })}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** بطاقة أدائي: التزام الموظف ومهامه المنجزة، أرقامه هو فقط */
export function PerformanceView() {
  const t = useTranslations('comms.me');
  const tc = useTranslations('common');
  const [days, setDays] = useState<7 | 30>(7);
  const perf = usePerformance(days);
  const p = perf.data;
  const c = p ? compliance(p) : null;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-body text-text-secondary">{t('hint')}</p>
      <ChipGroup
        label={t('window')}
        value={[String(days) as '7' | '30']}
        onChange={(v) => v[0] && setDays(Number(v[0]) as 7 | 30)}
        options={[
          { value: '7', label: t('week') },
          { value: '30', label: t('month') },
        ]}
      />
      {perf.error && !p ? (
        <InlineAlert
          tone="danger"
          icon={TriangleAlert}
          title={t('loadError')}
          action={
            <Button size="field" variant="secondary" icon={RotateCw} onClick={perf.reload}>
              {tc('retry')}
            </Button>
          }
        />
      ) : !p ? (
        <Skeleton className="h-72 rounded-xl" />
      ) : (
        <>
          <Card className="flex flex-col items-center gap-3 p-6 text-center">
            <span className="text-label text-text-secondary">{t('compliance')}</span>
            <span className="text-display font-bold tabular-nums">
              {c === null ? '—' : `${c}%`}
            </span>
            <LevelBadge level={performanceLevel(c)} />
            <span className="text-caption text-text-secondary">{t('complianceHint')}</span>
          </Card>
          <div className="grid grid-cols-2 gap-3">
            <Stat
              icon={CircleCheck}
              label={t('completed')}
              value={String(p.completed)}
              hint={t('of', { n: p.due })}
            />
            <Stat icon={Clock} label={t('completedOnTime')} value={String(p.completed_on_time)} />
            <Stat icon={RotateCcw} label={t('returned')} value={String(p.returned)} />
            {p.attendance && (
              <Stat
                icon={CalendarCheck}
                label={t('attendanceDays')}
                value={String(p.attendance.days)}
                hint={`${t('lateDays')}: ${p.attendance.late_days}`}
              />
            )}
          </div>
          {p.days.some((d) => d.due > 0) && (
            <section aria-labelledby="me-days" className="flex flex-col gap-3">
              <SectionTitle id="me-days">{t('daysChart')}</SectionTitle>
              <Card className="p-4">
                <DayBars days={p.days.filter((d) => d.due > 0)} />
              </Card>
            </section>
          )}
        </>
      )}
    </div>
  );
}
