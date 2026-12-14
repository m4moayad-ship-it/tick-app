'use client';

import type { Tables } from '@tick/db-types';
import { pct } from '@tick/domain';
import type { Locale } from '@tick/i18n';
import {
  ArrowRight,
  CalendarDays,
  Download,
  FileSpreadsheet,
  Hourglass,
  Printer,
  ShieldCheck,
  Timer,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { BarChart, TrendLine } from '@/components/console/charts';
import { PageHeader } from '@/components/console/console-shell';
import { useSession } from '@/components/session-provider';
import { Button, IconButton } from '@/components/ui/button';
import { ChipGroup, TextInput } from '@/components/ui/forms';
import { Card, InlineAlert, SectionTitle, Skeleton } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { Link } from '@/i18n/navigation';
import { useFmt } from '@/lib/format';
import {
  shiftDay,
  useReport,
  type AttendanceReport,
  type Blockage,
  type Compliance,
  type Consumption,
  type CustomReport,
  type Delays,
  type OutOfRange,
  type Overrides,
  type Roi,
} from '@/lib/reports';
import { riyadhToday } from '@/lib/scheduling';
import { useUnitNames } from '@/lib/tasks';
import { useModules } from '@/lib/modules';
import { useDb } from '@/lib/use-db';
import { download, makeCsv, makeXlsx, type Cell } from '@/lib/xlsx';

type Period = '7d' | '30d' | '90d' | 'custom';
type Table = { title: string; rows: Cell[][] };
const DAYS: Record<Exclude<Period, 'custom'>, number> = { '7d': 7, '30d': 30, '90d': 90 };
const RTL: Locale[] = ['ar', 'ur'];

/** قسم تقرير: عنوان، محتوى، وتصدير CSV لجدوله */
function Section({
  id,
  title,
  table,
  children,
  wide,
}: {
  id: string;
  title: string;
  table: Table | null;
  children: ReactNode;
  wide?: boolean;
}) {
  const t = useTranslations('console.reports');
  return (
    <Card
      as="section"
      aria-labelledby={id}
      className={`flex flex-col gap-4 p-5 break-inside-avoid ${wide ? 'lg:col-span-2' : ''}`}
    >
      <div className="flex items-start justify-between gap-2">
        <SectionTitle id={id}>{title}</SectionTitle>
        {table && table.rows.length > 1 && (
          <IconButton
            size="compact"
            icon={Download}
            label={t('csv', { title })}
            className="print:hidden"
            onClick={() => download(`${id}.csv`, makeCsv(table.rows), 'text/csv;charset=utf-8')}
          />
        )}
      </div>
      {children}
    </Card>
  );
}

function Stat({
  icon: Icon,
  value,
  label,
  sub,
  tone = 'text-primary',
}: {
  icon: typeof Hourglass;
  value: ReactNode;
  label: string;
  sub?: string;
  tone?: string;
}) {
  return (
    <Card className="flex flex-col gap-2 p-5 break-inside-avoid">
      <Icon aria-hidden size={22} className={tone} />
      <span className={`text-display font-bold tabular-nums ${tone}`}>{value}</span>
      <span className="text-label font-semibold">{label}</span>
      {sub && <span className="text-caption text-text-secondary">{sub}</span>}
    </Card>
  );
}

function SimpleTable({ rows, caption }: { rows: Cell[][]; caption: string }) {
  if (rows.length <= 1) return null;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-label">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-border text-start text-caption text-text-secondary">
            {rows[0]!.map((h, i) => (
              <th key={i} scope="col" className="px-2 py-2 text-start font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.slice(1).map((r, i) => (
            <tr key={i} className="border-b border-border last:border-0">
              {r.map((c, j) => (
                <td key={j} className={`px-2 py-2 ${typeof c === 'number' ? 'tabular-nums' : ''}`}>
                  {c ?? '—'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Empty = ({ text }: { text: string }) => (
  <p className="text-label text-text-secondary">{text}</p>
);

/**
 * التقارير: من السجل الفعلي (دوال report_* في القاعدة)، بفترة وموقع،
 * وتصدير CSV لكل قسم، وExcel لكل الأقسام، وPDF بالطباعة (الخط العربي كما يظهر).
 */
export default function ReportsPage() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  const today = riyadhToday();
  const [period, setPeriod] = useState<Period[]>(['30d']);
  const [custom, setCustom] = useState({ from: shiftDay(today, -13), to: today });
  const [siteId, setSiteId] = useState<string>('');
  const [fieldId, setFieldId] = useState<string>('');
  const p = period[0]!;
  const from = p === 'custom' ? custom.from : shiftDay(today, -(DAYS[p] - 1));
  const to = p === 'custom' ? custom.to : today;
  const site = siteId || null;

  const sites = useDb<Tables<'sites'>[]>(co && `sites:${co}`, (db) =>
    db.from('sites').select('*').eq('company_id', co!).order('created_at'),
  );
  const fields = useDb<Tables<'custom_field_defs'>[]>(co && `fields-reportable:${co}`, (db) =>
    db
      .from('custom_field_defs')
      .select('*')
      .eq('company_id', co!)
      .eq('reportable', true)
      .in('entity', ['site', 'person', 'item'])
      .order('created_at'),
  );
  const unitLabel = useUnitNames();
  const comp = useReport<Compliance>('compliance', from, to, site);
  const delays = useReport<Delays>('delays', from, to, site);
  const blockage = useReport<Blockage>('blockage', from, to, site);
  const overrides = useReport<Overrides>('overrides', from, to, site);
  const usage = useReport<Consumption>('consumption', from, to, site);
  const modules = useModules();
  const att = useReport<AttendanceReport>('attendance', from, to, site, modules.attendance);
  const oor = useReport<OutOfRange>('out_of_range', from, to, site, modules.readings);
  const roi = useReport<Roi>('roi', from, to, site);
  const customField = fields.data?.find((f) => f.id === fieldId) ?? null;
  const customRep = useDb<CustomReport>(
    co && customField && `report:custom:${customField.id}:${from}:${to}:${site ?? 'all'}`,
    (db) =>
      db.rpc('report_custom', {
        p_field: customField!.id,
        p_from: from,
        p_to: to,
        p_site: site ?? undefined,
      }) as never,
  );

  const name = (v: LocalizedText | null | undefined) =>
    v ? lt(v, locale) : t('console.reports.unknownPerson');
  const reasonLabel = (k: string) =>
    k === 'unknown'
      ? t('console.reports.unknownReason')
      : t(`console.company.reqTypes.${k as 'material'}`);
  const ovrLabel = (k: string) =>
    k === 'other'
      ? t('console.inventory.damageReasons.other')
      : t(`override.reasons.${k as 'small'}`);
  const dmgLabel = (k: string) =>
    t(
      `console.inventory.damageReasons.${(['expired', 'spoiled', 'dropped'].includes(k) ? k : 'other') as 'other'}`,
    );
  const r = (k: string, v?: Record<string, string | number>) =>
    t(`console.reports.${k}` as 'console.reports.roi', v as never);

  // ── الجداول (للشاشة والتصدير) ─────────────────────────────────────────────
  const c = comp.data;
  const compTable: Table | null = c && {
    title: r('compliance'),
    rows: [
      [r('col.day'), r('col.due'), r('col.started'), r('col.onTime'), r('col.completed')],
      ...c.days.map((d) => [d.day, d.due, d.started, d.on_time, d.completed]),
    ],
  };
  const d = delays.data;
  const delayTable: Table | null = d && {
    title: r('delays'),
    rows: [
      [r('col.template'), r('col.tasks'), r('col.avgLate')],
      ...d.templates.map((x) => [name(x.name), x.tasks, x.avg_late_min]),
    ],
  };
  const b = blockage.data;
  const blockTable: Table | null = b && {
    title: r('blockage'),
    rows: [
      [r('col.reason'), r('col.tasks'), r('col.hours')],
      ...b.reasons.map((x) => [reasonLabel(x.reason), x.tasks, x.hours]),
    ],
  };
  const o = overrides.data;
  const ovrTable: Table | null = o && {
    title: r('overrides'),
    rows: [
      [r('col.person'), r('col.overrides'), r('col.completedAfter'), r('col.reasons')],
      ...o.people.map((x) => [
        name(x.name),
        x.total,
        x.completed,
        Object.entries(x.reasons ?? {})
          .map(([k, n]) => `${ovrLabel(k)} ${n}`)
          .join('، '),
      ]),
    ],
  };
  const u = usage.data;
  const usageTable: Table | null = u && {
    title: r('consumption'),
    rows: [
      [r('col.item'), r('col.used'), r('col.damaged'), r('col.unit')],
      ...u.items.map((x) => [
        name(x.name),
        Number(x.used),
        Number(x.damaged),
        unitLabel(x.unit_id),
      ]),
    ],
  };
  const a = att.data;
  const attTable: Table | null = a && {
    title: r('attendance'),
    rows: [
      [
        r('col.person'),
        r('col.days'),
        r('col.lateDays'),
        r('col.lateMin'),
        r('col.earlyMin'),
        r('col.flagged'),
        r('col.absences'),
      ],
      ...a.people.map((x) => [
        name(x.name),
        x.days,
        x.late_days,
        x.late_minutes,
        x.early_minutes,
        x.flagged,
        x.absences,
      ]),
    ],
  };
  const q = oor.data;
  const oorTable: Table | null = q && {
    title: r('outOfRange'),
    rows: [
      [r('col.time'), r('col.task'), r('col.step'), r('col.field'), r('col.value'), r('col.range')],
      ...q.rows.map((x) => [
        `${fmt.date(x.done_at)} ${fmt.time(x.done_at)}`,
        `${x.code} ${name(x.task_title)}`,
        name(x.step_title),
        x.label ? name(x.label) : x.field,
        `${String(x.value ?? '')} ${x.unit ?? ''}`.trim(),
        `${x.min ?? '—'} – ${x.max ?? '—'}`,
      ]),
    ],
  };
  const ro = roi.data;
  const beforePct = ro ? pct(ro.before.on_time, ro.before.started) : null;
  const afterPct = ro ? pct(ro.after.on_time, ro.after.started) : null;
  const roiTable: Table | null = ro && {
    title: r('roi'),
    rows: [
      [r('col.metric'), r('col.valueCol')],
      [r('hoursSaved'), ro.avoided_hours],
      [r('protected'), ro.protected_tasks],
      [r('avgResolve'), ro.avg_resolve_hours],
      [r('savedTasks'), ro.saved_tasks],
      [r('onTimeBefore'), beforePct],
      [r('onTimeAfter'), afterPct],
    ],
  };
  const cr = customRep.data;
  const customTable: Table | null = cr &&
    customField && {
      title: lt(customField.label as LocalizedText, locale),
      rows:
        cr.entity === 'item'
          ? [
              [r('col.valueCol'), r('col.entities'), r('col.usedMoves'), r('col.damagedMoves')],
              ...cr.groups.map((g) => [
                g.value || '—',
                g.entities,
                g.used_moves ?? 0,
                g.damaged_moves ?? 0,
              ]),
            ]
          : cr.entity === 'person'
            ? [
                [r('col.valueCol'), r('col.entities'), r('col.completed'), r('col.lateMin')],
                ...cr.groups.map((g) => [
                  g.value || '—',
                  g.entities,
                  g.completed ?? 0,
                  g.late_minutes ?? 0,
                ]),
              ]
            : [
                [
                  r('col.valueCol'),
                  r('col.entities'),
                  r('col.due'),
                  r('col.completed'),
                  r('col.onTime'),
                ],
                ...cr.groups.map((g) => [
                  g.value || '—',
                  g.entities,
                  g.tasks ?? 0,
                  g.completed ?? 0,
                  g.on_time ?? 0,
                ]),
              ],
    };
  const tables = [
    roiTable,
    compTable,
    delayTable,
    blockTable,
    ovrTable,
    usageTable,
    attTable,
    oorTable,
    customTable,
  ].filter(Boolean) as Table[];
  const anyError = [comp, delays, blockage, overrides, usage, att, oor, roi].find((x) => x.error);
  const siteName = sites.data?.find((s) => s.id === site);

  function exportExcel() {
    const head: Table = {
      title: r('summary'),
      rows: [
        [r('col.metric'), r('col.valueCol')],
        [r('period'), `${from} → ${to}`],
        [
          t('console.panel.site'),
          siteName ? lt(siteName.name as LocalizedText, locale) : r('allSites'),
        ],
      ],
    };
    const bytes = makeXlsx(
      [head, ...tables].map((x) => ({ name: x.title, rows: x.rows })),
      { rtl: RTL.includes(locale) },
    );
    download(
      `tick-reports-${from}-${to}.xlsx`,
      bytes as BlobPart,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
  }

  const dayLabels = (c?.days ?? []).map((x) =>
    new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
      new Date(`${x.day}T12:00:00Z`),
    ),
  );
  const trend = (c?.days ?? [])
    .filter((x) => x.started > 0)
    .map((x) => Math.round((x.on_time / x.started) * 100));

  return (
    <>
      <PageHeader
        title={t('console.nav.reports')}
        description={`${t('console.reports.description')} · ${fmt.date(`${from}T12:00:00Z`)} – ${fmt.date(`${to}T12:00:00Z`)}`}
        actions={
          <span className="flex flex-wrap gap-2 print:hidden">
            <Link
              href="/console/reports/daily"
              className="inline-flex min-h-touch-console items-center gap-2 rounded-lg bg-primary px-4 text-label font-semibold text-on-primary hover:bg-primary-hover"
            >
              <CalendarDays aria-hidden size={18} />
              {t('commsAdmin.daily.open')}
            </Link>
            <Button
              size="console"
              variant="secondary"
              icon={FileSpreadsheet}
              disabled={tables.length === 0}
              onClick={exportExcel}
            >
              {r('excel')}
            </Button>
            <Button
              size="console"
              variant="secondary"
              icon={Printer}
              onClick={() => window.print()}
            >
              {r('pdf')}
            </Button>
          </span>
        }
      />
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <ChipGroup
          label={r('period')}
          value={period}
          onChange={(v) => setPeriod(v as Period[])}
          options={(['7d', '30d', '90d', 'custom'] as Period[]).map((k) => ({
            value: k,
            label: r(`periods.${k}`),
          }))}
        />
        {p === 'custom' && (
          <span className="flex items-center gap-2">
            <div className="w-40">
              <TextInput
                type="date"
                lang="en"
                aria-label={r('from')}
                value={custom.from}
                max={custom.to}
                onChange={(e) => e.target.value && setCustom({ ...custom, from: e.target.value })}
              />
            </div>
            <span aria-hidden>–</span>
            <div className="w-40">
              <TextInput
                type="date"
                lang="en"
                aria-label={r('to')}
                value={custom.to}
                min={custom.from}
                max={today}
                onChange={(e) => e.target.value && setCustom({ ...custom, to: e.target.value })}
              />
            </div>
          </span>
        )}
        {(sites.data?.length ?? 0) > 1 && (
          <select
            aria-label={t('console.panel.site')}
            value={siteId}
            onChange={(e) => setSiteId(e.target.value)}
            className="min-h-touch-console rounded-lg border border-border-input bg-surface px-3 text-label font-semibold"
          >
            <option value="">{r('allSites')}</option>
            {sites.data!.map((s) => (
              <option key={s.id} value={s.id}>
                {lt(s.name as LocalizedText, locale)}
              </option>
            ))}
          </select>
        )}
      </div>
      <p className="hidden text-label print:block">
        {r('period')}: {from} – {to} ·{' '}
        {siteName ? lt(siteName.name as LocalizedText, locale) : r('allSites')}
      </p>

      {anyError && (
        <InlineAlert
          tone="danger"
          icon={TriangleAlert}
          title={
            anyError.error === 'invalid_time' ? t('run.errors.invalid_time') : t('tasks.loadError')
          }
        />
      )}

      {/* تقرير العائد: الرقم الذي يقنع الإدارة */}
      <section aria-labelledby="roi" className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 id="roi" className="text-h2 font-bold">
            {r('roi')}
          </h2>
          {roiTable && (
            <IconButton
              size="compact"
              icon={Download}
              label={r('csv', { title: r('roi') })}
              className="print:hidden"
              onClick={() => download('roi.csv', makeCsv(roiTable.rows), 'text/csv;charset=utf-8')}
            />
          )}
        </div>
        {!ro ? (
          <Skeleton className="h-36 rounded-lg" />
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <Stat
              icon={Hourglass}
              value={fmt.number(ro.avoided_hours)}
              label={r('hoursSaved')}
              sub={r('hoursSavedExplain', { n: ro.protected_tasks })}
            />
            <Stat
              icon={Timer}
              value={ro.avg_resolve_hours === null ? '—' : fmt.number(ro.avg_resolve_hours)}
              label={r('avgResolve')}
              sub={r('avgResolveSub', { n: ro.shortages_resolved })}
            />
            <Stat
              icon={ShieldCheck}
              value={fmt.number(ro.saved_tasks)}
              label={r('savedTasks')}
              sub={r('savedTasksSub')}
            />
            <Stat
              icon={
                afterPct !== null && beforePct !== null && afterPct < beforePct
                  ? TrendingDown
                  : TrendingUp
              }
              tone={
                afterPct !== null && beforePct !== null && afterPct < beforePct
                  ? 'text-status-blocked'
                  : 'text-primary'
              }
              value={
                beforePct === null || afterPct === null ? (
                  '—'
                ) : (
                  // قبل ثم بعد باتجاه القراءة: السهم ينعكس في العربية والأردو
                  <span className="inline-flex items-center gap-2">
                    <span className="text-text-secondary">{fmt.number(beforePct)}%</span>
                    <ArrowRight aria-hidden size={28} className="rtl:-scale-x-100" />
                    <span>{fmt.number(afterPct)}%</span>
                  </span>
                )
              }
              label={r('onTimeChange')}
              sub={
                ro.before.from
                  ? r('onTimeChangeExplain', { from: fmt.date(`${ro.before.from}T12:00:00Z`) })
                  : undefined
              }
            />
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2 print:block print:space-y-6">
        <Section id="compliance" title={r('compliance')} table={compTable} wide>
          {!c ? (
            <Skeleton className="h-48 rounded-lg" />
          ) : c.due === 0 ? (
            <Empty text={r('empty')} />
          ) : (
            <>
              <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
                {[
                  [r('col.due'), fmt.number(c.due)],
                  [
                    r('col.completed'),
                    `${fmt.number(c.completed)} (${fmt.number(pct(c.completed, c.due) ?? 0)}%)`,
                  ],
                  [r('col.started'), fmt.number(c.started)],
                  [t('kpi.onTime'), `${fmt.number(pct(c.on_time, c.started) ?? 0)}%`],
                ].map(([k, v]) => (
                  <div key={k} className="flex flex-col">
                    <dt className="text-caption text-text-secondary">{k}</dt>
                    <dd className="text-h2 font-bold tabular-nums">{v}</dd>
                  </div>
                ))}
              </dl>
              {trend.length > 1 && (
                <TrendLine
                  points={trend}
                  label={r('trendA11y', { from: trend[0]!, to: trend.at(-1)! })}
                />
              )}
              {c.days.length <= 31 && (
                <BarChart
                  caption={r('compliance')}
                  data={c.days.map((x, i) => ({
                    label: dayLabels[i]!,
                    values: {
                      on_time: x.on_time,
                      late: x.started - x.on_time,
                      not_started: x.due - x.started,
                    },
                  }))}
                  series={[
                    { key: 'on_time', label: t('kpi.onTime'), color: 'bg-status-ready' },
                    { key: 'late', label: r('startedLate'), color: 'bg-status-late' },
                    { key: 'not_started', label: r('notStarted'), color: 'bg-border-strong' },
                  ]}
                />
              )}
            </>
          )}
        </Section>

        <Section id="delays" title={r('delays')} table={delayTable}>
          {!d ? (
            <Skeleton className="h-48 rounded-lg" />
          ) : d.started === 0 ? (
            <Empty text={r('empty')} />
          ) : (
            <>
              <p className="text-label text-text-secondary">
                {r('delaysSummary', {
                  late: d.late,
                  started: d.started,
                  avg: d.avg_late_min ?? 0,
                  overdue: d.not_started_overdue,
                })}
              </p>
              <BarChart
                caption={r('delays')}
                unit={r('tasksUnit')}
                data={(['on_time', 'm15', 'm30', 'm60', 'over60'] as const).map((k) => ({
                  label: r(`buckets.${k}`),
                  values: { n: d.buckets[k] },
                }))}
                series={[{ key: 'n', label: r('col.tasks'), color: 'bg-status-late' }]}
              />
              {delayTable && <SimpleTable rows={delayTable.rows} caption={r('slowTemplates')} />}
            </>
          )}
        </Section>

        <Section id="blockage" title={r('blockage')} table={blockTable}>
          {!b ? (
            <Skeleton className="h-48 rounded-lg" />
          ) : b.episodes === 0 ? (
            <Empty text={r('noBlocks')} />
          ) : (
            <>
              <p className="text-label text-text-secondary">
                {r('blockSummary', { tasks: b.tasks, hours: b.hours })}
              </p>
              <BarChart
                caption={r('blockage')}
                unit={r('hoursUnit')}
                data={b.reasons.map((x) => ({
                  label: reasonLabel(x.reason),
                  values: { h: Number(x.hours) },
                }))}
                series={[{ key: 'h', label: r('col.hours'), color: 'bg-status-blocked' }]}
              />
            </>
          )}
        </Section>

        <Section id="overrides" title={r('overrides')} table={ovrTable}>
          {!o ? (
            <Skeleton className="h-32 rounded-lg" />
          ) : o.total === 0 ? (
            <Empty text={r('noOverrides')} />
          ) : (
            <SimpleTable rows={ovrTable!.rows} caption={r('overrides')} />
          )}
        </Section>

        <Section id="consumption" title={r('consumption')} table={usageTable}>
          {!u ? (
            <Skeleton className="h-32 rounded-lg" />
          ) : u.items.length === 0 ? (
            <Empty text={r('empty')} />
          ) : (
            <>
              <SimpleTable rows={usageTable!.rows} caption={r('consumption')} />
              {Object.keys(u.damage_reasons).length > 0 && (
                <p className="text-caption text-text-secondary">
                  {r('damageReasons')}:{' '}
                  {Object.entries(u.damage_reasons)
                    .map(([k, n]) => `${dmgLabel(k)} ${fmt.number(n)}`)
                    .join(' · ')}
                </p>
              )}
            </>
          )}
        </Section>

        {modules.attendance && (
          <Section id="attendance" title={r('attendance')} table={attTable}>
            {!a ? (
              <Skeleton className="h-32 rounded-lg" />
            ) : a.people.length === 0 ? (
              <Empty text={r('empty')} />
            ) : (
              <SimpleTable rows={attTable!.rows} caption={r('attendance')} />
            )}
          </Section>
        )}

        {modules.readings && (
          <Section id="out-of-range" title={r('outOfRange')} table={oorTable} wide>
            {!q ? (
              <Skeleton className="h-32 rounded-lg" />
            ) : q.total === 0 ? (
              <Empty text={r('noReadings')} />
            ) : (
              <>
                <p className="text-label text-text-secondary">
                  {q.fields
                    .map((f) => `${f.label ? name(f.label) : '—'}: ${fmt.number(f.n)}`)
                    .join(' · ')}
                </p>
                <SimpleTable rows={oorTable!.rows} caption={r('outOfRange')} />
              </>
            )}
          </Section>
        )}

        <Section id="custom" title={r('customTitle')} table={customTable} wide>
          {(fields.data?.length ?? 0) === 0 ? (
            <Empty text={r('noReportable')} />
          ) : (
            <>
              <select
                aria-label={r('customField')}
                value={fieldId}
                onChange={(e) => setFieldId(e.target.value)}
                className="min-h-touch-console w-fit rounded-lg border border-border-input bg-surface px-3 text-label font-semibold print:hidden"
              >
                <option value="">{r('pickField')}</option>
                {fields.data!.map((f) => (
                  <option key={f.id} value={f.id}>
                    {lt(f.label as LocalizedText, locale)} ·{' '}
                    {t(`console.company.entities.${f.entity as 'site'}`)}
                  </option>
                ))}
              </select>
              {customField &&
                (!cr ? (
                  <Skeleton className="h-24 rounded-lg" />
                ) : (
                  <SimpleTable rows={customTable!.rows} caption={r('customTitle')} />
                ))}
            </>
          )}
        </Section>
      </div>
    </>
  );
}
