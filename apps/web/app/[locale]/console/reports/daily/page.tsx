'use client';

import { compliance } from '@tick/domain';
import type { Locale } from '@tick/i18n';
import {
  CalendarCheck,
  CircleCheck,
  Clock,
  FileSpreadsheet,
  FileText,
  Gauge,
  Hourglass,
  ListChecks,
  Lock,
  Megaphone,
  OctagonX,
  Play,
  Printer,
  Radio,
  RotateCw,
  Timer,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState, type ReactNode } from 'react';
import { PageHeader } from '@/components/console/console-shell';
import { StatusBadge } from '@/components/status-badge';
import { badgeFor } from '@/components/status';
import { Button } from '@/components/ui/button';
import { TextInput } from '@/components/ui/forms';
import { Card, InlineAlert, SectionTitle, Skeleton } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { Link } from '@/i18n/navigation';
import type { DailySummary } from '@/lib/comms';
import { useFmt } from '@/lib/format';
import { riyadhToday } from '@/lib/scheduling';
import { useDb } from '@/lib/use-db';
import { download, makeCsv, makeXlsx, type Cell } from '@/lib/xlsx';
import type { TaskStatus } from '@tick/domain';

const RTL: Locale[] = ['ar', 'ur'];
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MISSING = [
  'material',
  'asset',
  'condition_photo',
  'person_qualification',
  'permit',
  'site_check',
  'predecessor',
] as const;
type Missing = (typeof MISSING)[number];
type SavedDay = { day: string; due: number; completed: number; on_time: number };

/** التقرير اليومي: يُحفظ ويُرسل تلقائياً بعد نهاية يوم العمل، ويُصدَّر بضغطة */
export default function DailyReportPage() {
  return (
    <Suspense>
      <DailyReport />
    </Suspense>
  );
}

function Kpi({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <Card className="flex flex-col gap-1 p-4 break-inside-avoid">
      <span
        className={`inline-flex items-center gap-1.5 text-label ${tone ?? 'text-text-secondary'}`}
      >
        <Icon aria-hidden size={18} />
        {label}
      </span>
      <span className="text-h2 font-bold tabular-nums">{value}</span>
    </Card>
  );
}

function Block({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <Card as="section" aria-labelledby={id} className="flex flex-col gap-3 p-5 break-inside-avoid">
      <SectionTitle id={id}>{title}</SectionTitle>
      {children}
    </Card>
  );
}

function Counts({ rows, empty }: { rows: Array<{ label: string; count: number }>; empty: string }) {
  if (rows.length === 0) return <p className="text-body text-text-secondary">{empty}</p>;
  const max = Math.max(...rows.map((r) => r.count));
  return (
    <ul className="flex flex-col gap-2">
      {rows.map((r) => (
        <li key={r.label} className="flex items-center gap-3">
          <span className="w-40 shrink-0 text-label">{r.label}</span>
          <span className="h-3 flex-1 overflow-hidden rounded-full bg-bg">
            <span
              className="block h-full rounded-full bg-status-late"
              style={{ width: `${(r.count / max) * 100}%` }}
            />
          </span>
          <span className="w-8 shrink-0 text-end text-label font-bold tabular-nums">{r.count}</span>
        </li>
      ))}
    </ul>
  );
}

function DailyReport() {
  const t = useTranslations('commsAdmin.daily');
  const tr = useTranslations('comms.reasons');
  const ts = useTranslations('status');
  const tc = useTranslations('common');
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const params = useSearchParams();
  const today = riyadhToday();
  const fromUrl = params.get('day');
  const [day, setDay] = useState(
    fromUrl && DAY_RE.test(fromUrl) && fromUrl <= today ? fromUrl : today,
  );

  const report = useDb<DailySummary>(
    `daily-report:${day}`,
    (db) => db.rpc('daily_report', { p_day: day }) as never,
  );
  const saved = useDb<SavedDay[]>(
    'daily-report-days',
    (db) => db.rpc('daily_report_days', { p_limit: 14 }) as never,
  );
  const r = report.data;
  const denied = report.error !== null && /not allowed|permission/i.test(report.error);

  const reasonRows = (r?.delay_reasons ?? []).map((x) => ({
    label: tr(x.reason as 'other'),
    count: x.count,
  }));
  const blockRows = (r?.block_reasons ?? []).map((x) => ({
    label: (MISSING as readonly string[]).includes(x.kind)
      ? t(`missing.${x.kind as Missing}`)
      : x.kind,
    count: x.count,
  }));
  const c = r ? compliance(r.tasks) : null;

  function tables(): Array<{ name: string; rows: Cell[][] }> {
    if (!r) return [];
    const k = r.tasks;
    const out: Array<{ name: string; rows: Cell[][] }> = [
      {
        name: t('tasks'),
        rows: [
          [t('metric'), t('value')],
          [t('due'), k.due],
          [t('completed'), k.completed],
          [t('onTime'), k.on_time],
          [t('late'), k.late],
          [t('notStarted'), k.not_started],
          [t('blocked'), k.blocked],
          [t('inProgress'), k.in_progress],
          [t('cancelled'), k.cancelled],
          [t('compliance'), c === null ? '' : `${c}%`],
          ...(r.attendance
            ? [
                [t('present'), r.attendance.present],
                [t('lateArrivals'), r.attendance.late],
                [t('absent'), r.attendance.absent],
              ]
            : []),
        ],
      },
      {
        name: t('delayReasons'),
        rows: [[t('reason'), t('count')], ...reasonRows.map((x) => [x.label, x.count])],
      },
      {
        name: t('blockReasons'),
        rows: [[t('reason'), t('count')], ...blockRows.map((x) => [x.label, x.count])],
      },
      {
        name: t('sites'),
        rows: [
          [t('site'), t('due'), t('completed'), t('onTime'), t('late'), t('blocked')],
          ...r.sites.map((s) => [
            lt(s.name as LocalizedText, locale),
            s.due,
            s.completed,
            s.on_time,
            s.late,
            s.blocked,
          ]),
        ],
      },
      {
        name: t('lateTasks'),
        rows: [
          [t('code'), t('task'), t('status'), t('lateBy'), t('reason')],
          ...r.late_tasks.map((x) => [
            x.code,
            lt(x.title as LocalizedText, locale),
            ts(badgeFor(x.status as TaskStatus)),
            x.late_min,
            x.reason ? tr(x.reason as 'other') : '',
          ]),
        ],
      },
    ];
    return out;
  }

  function exportExcel() {
    const bytes = makeXlsx(tables(), { rtl: RTL.includes(locale) });
    download(
      `tick-daily-${day}.xlsx`,
      bytes as BlobPart,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
  }
  function exportCsv() {
    const rows = tables().flatMap((x) => [[x.name], ...x.rows, []]);
    download(`tick-daily-${day}.csv`, `﻿${makeCsv(rows)}`, 'text/csv;charset=utf-8');
  }

  return (
    <>
      <PageHeader
        title={t('title')}
        description={`${t('subtitle')} · ${fmt.dateLong(`${day}T12:00:00Z`)}`}
        actions={
          <span className="flex flex-wrap gap-2 print:hidden">
            <Button
              size="console"
              variant="secondary"
              icon={FileSpreadsheet}
              disabled={!r}
              onClick={exportExcel}
            >
              {t('exportExcel')}
            </Button>
            <Button
              size="console"
              variant="secondary"
              icon={FileText}
              disabled={!r}
              onClick={exportCsv}
            >
              {t('exportCsv')}
            </Button>
            <Button
              size="console"
              variant="secondary"
              icon={Printer}
              disabled={!r}
              onClick={() => window.print()}
            >
              {t('print')}
            </Button>
          </span>
        }
      />
      <div className="flex flex-wrap items-end gap-3 print:hidden">
        <label className="flex flex-col gap-1 text-label font-semibold" htmlFor="daily-day">
          {t('pickDay')}
          <TextInput
            id="daily-day"
            type="date"
            value={day}
            max={today}
            onChange={(e) => DAY_RE.test(e.target.value) && setDay(e.target.value)}
            className="w-48"
          />
        </label>
        <div role="group" aria-label={t('pickDay')} className="flex flex-wrap gap-2">
          {[today, ...(saved.data ?? []).map((s) => s.day).filter((d) => d !== today)]
            .slice(0, 8)
            .map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={d === day}
                onClick={() => setDay(d)}
                className={`min-h-touch-console rounded-full border px-4 text-label font-semibold ${
                  d === day
                    ? 'border-primary bg-primary text-on-primary'
                    : 'border-border bg-surface'
                }`}
              >
                {d === today ? t('today') : fmt.date(`${d}T12:00:00Z`)}
              </button>
            ))}
        </div>
      </div>

      {denied ? (
        <InlineAlert tone="info" icon={Lock} title={t('noPermission')} />
      ) : report.error ? (
        <InlineAlert
          tone="danger"
          icon={TriangleAlert}
          title={t('loadError')}
          action={
            <Button size="console" variant="secondary" icon={RotateCw} onClick={report.reload}>
              {tc('retry')}
            </Button>
          }
        />
      ) : !r ? (
        <Skeleton className="h-96 rounded-xl" />
      ) : (
        <>
          {r.live ? (
            <InlineAlert tone="info" icon={Radio} title={t('live')} />
          ) : (
            <InlineAlert
              tone="success"
              icon={CircleCheck}
              title={t('saved', {
                time: `${fmt.date(r.generated_at)} ${fmt.time(r.generated_at)}`,
              })}
            />
          )}
          <section aria-labelledby="daily-kpis" className="flex flex-col gap-3">
            <SectionTitle id="daily-kpis">{t('tasks')}</SectionTitle>
            {r.tasks.due === 0 && r.tasks.cancelled === 0 ? (
              <p className="text-body text-text-secondary">{t('empty')}</p>
            ) : (
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <Kpi icon={Gauge} label={t('compliance')} value={c === null ? '—' : `${c}%`} />
                <Kpi icon={ListChecks} label={t('due')} value={String(r.tasks.due)} />
                <Kpi
                  icon={CircleCheck}
                  label={t('completed')}
                  value={String(r.tasks.completed)}
                  tone="text-status-ready"
                />
                <Kpi
                  icon={Timer}
                  label={t('onTime')}
                  value={String(r.tasks.on_time)}
                  tone="text-status-ready"
                />
                <Kpi
                  icon={Clock}
                  label={t('late')}
                  value={String(r.tasks.late)}
                  tone="text-status-late"
                />
                <Kpi icon={Hourglass} label={t('notStarted')} value={String(r.tasks.not_started)} />
                <Kpi
                  icon={OctagonX}
                  label={t('blocked')}
                  value={String(r.tasks.blocked)}
                  tone="text-status-blocked"
                />
                <Kpi
                  icon={Play}
                  label={t('inProgress')}
                  value={String(r.tasks.in_progress)}
                  tone="text-status-in-progress"
                />
              </div>
            )}
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <Block id="daily-delay" title={t('delayReasons')}>
              <Counts rows={reasonRows} empty={t('none')} />
            </Block>
            <Block id="daily-block" title={t('blockReasons')}>
              <Counts rows={blockRows} empty={t('none')} />
            </Block>
            {r.attendance && (
              <Block id="daily-att" title={t('attendance')}>
                <div className="grid grid-cols-3 gap-3">
                  <Kpi
                    icon={CalendarCheck}
                    label={t('present')}
                    value={String(r.attendance.present)}
                    tone="text-status-ready"
                  />
                  <Kpi
                    icon={Clock}
                    label={t('lateArrivals')}
                    value={String(r.attendance.late)}
                    tone="text-status-late"
                  />
                  <Kpi
                    icon={OctagonX}
                    label={t('absent')}
                    value={String(r.attendance.absent)}
                    tone="text-status-blocked"
                  />
                </div>
              </Block>
            )}
            <Block id="daily-ann" title={t('announcements')}>
              {r.announcements.length === 0 ? (
                <p className="inline-flex items-center gap-1.5 text-body text-status-ready">
                  <CircleCheck aria-hidden size={18} />
                  {t('none')}
                </p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {r.announcements.map((a) => (
                    <li key={a.id}>
                      <Link
                        href="/console/announcements"
                        className="flex items-center gap-2 text-label hover:underline"
                      >
                        <Megaphone aria-hidden size={18} className="text-primary" />
                        <span className="flex-1">{a.title}</span>
                        <span className="tabular-nums text-text-secondary">
                          {a.reads}/{a.audience}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Block>
          </div>

          {r.sites.length > 0 && (
            <Block id="daily-sites" title={t('sites')}>
              <div className="overflow-x-auto">
                <table className="w-full text-start text-label">
                  <thead className="text-text-secondary">
                    <tr>
                      {[
                        t('site'),
                        t('due'),
                        t('completed'),
                        t('onTime'),
                        t('late'),
                        t('blocked'),
                      ].map((h) => (
                        <th key={h} scope="col" className="px-2 py-2 text-start font-semibold">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {r.sites.map((s) => (
                      <tr key={s.site_id} className="border-t border-border">
                        <th scope="row" className="px-2 py-2 text-start font-semibold">
                          {lt(s.name as LocalizedText, locale)}
                        </th>
                        <td className="px-2 py-2 tabular-nums">{s.due}</td>
                        <td className="px-2 py-2 tabular-nums">{s.completed}</td>
                        <td className="px-2 py-2 tabular-nums">{s.on_time}</td>
                        <td className="px-2 py-2 tabular-nums">{s.late}</td>
                        <td className="px-2 py-2 tabular-nums">{s.blocked}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Block>
          )}

          {r.late_tasks.length > 0 && (
            <Block id="daily-late" title={t('lateTasks')}>
              <ul className="flex flex-col divide-y divide-border">
                {r.late_tasks.map((x) => (
                  <li key={x.id} className="flex flex-wrap items-center gap-3 py-2">
                    <Link
                      href={`/console/tasks?task=${x.id}`}
                      className="font-mono text-label font-semibold hover:underline"
                    >
                      {x.code}
                    </Link>
                    <span className="min-w-40 flex-1 text-label">
                      {lt(x.title as LocalizedText, locale)}
                    </span>
                    <StatusBadge status={badgeFor(x.status as TaskStatus)} />
                    <span className="inline-flex items-center gap-1 text-label font-semibold text-status-late">
                      <Clock aria-hidden size={16} />
                      {t('minutes', { n: x.late_min })}
                    </span>
                    {x.reason && (
                      <span className="text-caption text-text-secondary">
                        {tr(x.reason as 'other')}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </Block>
          )}
        </>
      )}
    </>
  );
}
