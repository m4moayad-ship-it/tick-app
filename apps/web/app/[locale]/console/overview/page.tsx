'use client';

import { ChainsToday } from '@/components/chain-strip';
import type { Locale } from '@tick/i18n';
import { pct } from '@tick/domain';
import {
  AlarmClock,
  CheckCircle2,
  Circle,
  CircleCheck,
  Gauge,
  MonitorPlay,
  OctagonX,
  PackageSearch,
  PackageX,
  RotateCw,
  Thermometer,
  TriangleAlert,
  UsersRound,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect } from 'react';
import { PageHeader } from '@/components/console/console-shell';
import { LiveTaskCard } from '@/components/field/live-task';
import { KpiCard } from '@/components/kpi';
import { useSession } from '@/components/session-provider';
import { Button } from '@/components/ui/button';
import { Card, InlineAlert, Skeleton } from '@/components/ui/primitives';
import { lt } from '@/demo/types';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { useFmt, useNow } from '@/lib/format';
import { useModules } from '@/lib/modules';
import { BOARD, dayBounds, useOpsSnapshot, type OutOfRange } from '@/lib/reports';
import { useTableRealtime, useTasks, useUnitNames } from '@/lib/tasks';
import { useDb } from '@/lib/use-db';

const SETUP = ['site', 'items', 'template', 'team', 'schedule'] as const;
const SETUP_HREF: Record<(typeof SETUP)[number], string> = {
  site: '/console/site',
  items: '/console/inventory',
  template: '/console/templates',
  team: '/console/people',
  schedule: '/console/schedules',
};
/** خطوات البدء من القاعدة: موقع بإحداثيات، أصناف، قالب منشور، فريق، جدول */
function useSetup(co: string | null) {
  return useDb<Record<(typeof SETUP)[number], boolean>>(co && `setup:${co}`, async (db) => {
    const head = { count: 'exact' as const, head: true };
    const [site, items, tpl, team, sched] = await Promise.all([
      db.from('sites').select('id', head).eq('company_id', co!).not('lat', 'is', null),
      db.from('items').select('id', head).eq('company_id', co!),
      db
        .from('template_versions')
        .select('id', head)
        .eq('company_id', co!)
        .eq('status', 'published'),
      db.from('memberships').select('id', head).eq('company_id', co!).eq('active', true),
      db.from('schedules').select('id', head).eq('company_id', co!),
    ]);
    const error = site.error ?? items.error ?? tpl.error ?? team.error ?? sched.error;
    return {
      data: {
        site: (site.count ?? 0) > 0,
        items: (items.count ?? 0) > 0,
        template: (tpl.count ?? 0) > 0,
        team: (team.count ?? 0) > 1,
        schedule: (sched.count ?? 0) > 0,
      },
      error,
    };
  });
}

/** نظرة عامة لحظية (البرومبت §10.8.1): من القاعدة، وتتحدث مع كل تغيير */
export default function ConsoleOverview() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const now = useNow(30_000);
  const fmt = useFmt();
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  const modules = useModules();
  const snap = useOpsSnapshot(null);
  const s = snap.data;
  const day = s?.day ?? null;
  const tasks = useTasks(day && `day:${day}`, (q) => {
    const [from, to] = dayBounds(day!);
    return (
      q as unknown as { gte: (c: string, v: string) => { lt: (c: string, v: string) => unknown } }
    )
      .gte('due_at', from)
      .lt('due_at', to);
  });
  const unitLabel = useUnitNames();
  const setup = useSetup(co);
  const readings = useDb<OutOfRange>(
    modules.readings && day ? `oor-today:${co}:${day}` : null,
    (db) => db.rpc('report_out_of_range', { p_from: day!, p_to: day! }) as never,
  );
  useTableRealtime('tasks', co, () => {
    snap.reload();
    tasks.reload();
  });
  useTableRealtime('shortage_requests', co, snap.reload);
  useEffect(() => {
    const id = setInterval(snap.reload, 60_000);
    return () => clearInterval(id);
    // reload ثابت المعنى
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // خطوة الأصناف لا تخص شركة بلا مخزون
  const steps = SETUP.filter((k) => k !== 'items' || modules.inventory);
  const setupLeft = setup.data ? steps.filter((k) => !setup.data![k]) : [];
  const rows = (tasks.data ?? []).filter((x) => x.status !== 'cancelled');
  const onTime = s ? pct(s.on_time, s.started) : null;

  return (
    <>
      <PageHeader
        title={t('console.overview.title')}
        description={`${fmt.dateLong(now.toISOString())} · ${fmt.hijri(now.toISOString())}`}
        actions={
          <Link
            href="/tv"
            target="_blank"
            className="inline-flex min-h-touch-console items-center gap-2 rounded-lg border border-border-input bg-surface px-4 text-label font-semibold hover:bg-bg"
          >
            <MonitorPlay aria-hidden size={20} />
            {t('console.tv.open')}
          </Link>
        }
      />

      <ChainsToday />

      {setupLeft.length > 0 && (
        <Card className="flex flex-col gap-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-h2 font-bold">{t('console.setup.title')}</h2>
            <span className="text-label font-semibold tabular-nums text-text-secondary">
              {t('console.setup.progress', {
                done: steps.length - setupLeft.length,
                total: steps.length,
              })}
            </span>
          </div>
          <ol className="grid gap-2 md:grid-cols-5">
            {steps.map((k) => {
              const done = Boolean(setup.data?.[k]);
              return (
                <li key={k}>
                  <Link
                    href={SETUP_HREF[k]}
                    className={cn(
                      'flex min-h-touch-console items-center gap-2 rounded-lg border px-3 text-label font-semibold',
                      done
                        ? 'border-border text-text-secondary'
                        : 'border-primary bg-primary-subtle text-primary',
                    )}
                  >
                    {done ? (
                      <CheckCircle2 aria-hidden size={18} className="text-status-ready" />
                    ) : (
                      <Circle aria-hidden size={18} />
                    )}
                    {t(`console.setup.steps.${k}`)}
                  </Link>
                </li>
              );
            })}
          </ol>
        </Card>
      )}

      {snap.error ? (
        <InlineAlert
          tone="danger"
          icon={TriangleAlert}
          title={t('tasks.loadError')}
          action={
            <Button size="console" variant="secondary" icon={RotateCw} onClick={snap.reload}>
              {t('common.retry')}
            </Button>
          }
        />
      ) : !s ? (
        <Skeleton className="h-28 rounded-lg" />
      ) : (
        <section
          aria-label={t('console.overview.kpis')}
          className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7"
        >
          <KpiCard
            icon={CircleCheck}
            tone="success"
            label={t('kpi.completed')}
            value={`${fmt.number(s.completed)}/${fmt.number(s.total)}`}
            href="/console/tasks?f=completed"
          />
          <KpiCard
            icon={Gauge}
            label={t('kpi.onTime')}
            value={onTime === null ? '—' : `${fmt.number(onTime)}%`}
            sub={t('kpi.onTimeSub', { n: s.started })}
            href="/console/reports"
          />
          <KpiCard
            icon={OctagonX}
            tone={s.blocked ? 'danger' : 'neutral'}
            label={t('kpi.blocked')}
            value={fmt.number(s.blocked)}
            sub={s.at_risk ? t('kpi.atRisk', { n: s.at_risk }) : undefined}
            href="/console/tasks?f=blocked"
          />
          <KpiCard
            icon={AlarmClock}
            tone={s.late ? 'danger' : 'neutral'}
            label={t('kpi.late')}
            value={fmt.number(s.late)}
            href="/console/tasks?f=late"
          />
          {modules.attendance && (
            <KpiCard
              icon={UsersRound}
              tone={s.present < s.expected ? 'warning' : 'neutral'}
              label={t('kpi.present')}
              value={`${fmt.number(s.present)}/${fmt.number(s.expected)}`}
              href="/console/attendance"
            />
          )}
          {modules.inventory && (
            <>
              <KpiCard
                icon={PackageSearch}
                tone={s.shortages ? 'warning' : 'neutral'}
                label={t('kpi.shortages')}
                value={fmt.number(s.shortages)}
                href="/console/inventory"
              />
              <KpiCard
                icon={PackageX}
                tone={s.low_stock ? 'warning' : 'neutral'}
                label={t('console.overview.lowStock')}
                value={fmt.number(s.low_stock)}
                href="/console/inventory?f=low"
              />
            </>
          )}
        </section>
      )}

      {(readings.data?.rows ?? []).slice(0, 3).map((r) => (
        <InlineAlert
          key={`${r.task_id}:${r.field}`}
          tone="warning"
          icon={Thermometer}
          title={t('kpi.readingTitleGeneric', { field: r.label ? lt(r.label, locale) : r.field })}
        >
          <Link href={`/console/tasks?task=${r.task_id}`} className="underline">
            {t('kpi.readingBody', {
              task: `${r.code} ${lt(r.task_title, locale)}`,
              value: String(r.value ?? ''),
              unit: r.unit ?? '',
              time: fmt.time(r.done_at),
            })}
          </Link>
        </InlineAlert>
      ))}

      <div className="grid gap-6 xl:grid-cols-[1fr_20rem]">
        <section aria-labelledby="board" className="flex min-w-0 flex-col gap-3">
          <h2 id="board" className="text-h2 font-bold">
            {t('console.overview.board')}
          </h2>
          {!tasks.data ? (
            <Skeleton className="h-72 rounded-lg" />
          ) : rows.length === 0 ? (
            <Card className="p-8 text-center text-body text-text-secondary">
              {t('console.overview.noTasksToday')}
            </Card>
          ) : (
            <div className="grid gap-3 overflow-x-auto pb-2 lg:grid-flow-col lg:auto-cols-[minmax(15rem,1fr)]">
              {BOARD.map((col) => {
                const items = rows.filter((x) => col.statuses.includes(x.status));
                return (
                  <section
                    key={col.key}
                    aria-labelledby={`col-${col.key}`}
                    className="flex flex-col gap-2 rounded-xl bg-bg p-2"
                  >
                    <h3
                      id={`col-${col.key}`}
                      className="flex items-center justify-between px-2 py-1 text-label font-bold"
                    >
                      {t(`status.${col.key as 'ready'}`)}
                      <span className="tabular-nums text-text-secondary">
                        {fmt.number(items.length)}
                      </span>
                    </h3>
                    {items.map((x) => (
                      <LiveTaskCard
                        key={x.id}
                        task={x}
                        now={now}
                        showAssignee
                        unitLabel={unitLabel}
                        href={`/console/tasks?task=${x.id}`}
                      />
                    ))}
                  </section>
                );
              })}
            </div>
          )}
        </section>

        <aside className="flex flex-col gap-6">
          {modules.inventory && (
            <Card as="section" aria-labelledby="short" className="flex flex-col gap-3 p-4">
              <h2
                id="short"
                className="flex items-center justify-between text-card-title font-bold"
              >
                {t('console.overview.shortages')}
                {s && (
                  <span className="text-label tabular-nums text-text-secondary">
                    {fmt.number(s.shortages)}
                  </span>
                )}
              </h2>
              {!s || s.shortage_list.length === 0 ? (
                <p className="text-label text-text-secondary">{t('requests.empty')}</p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {s.shortage_list.map((x) => (
                    <li key={x.id}>
                      <Link
                        href={`/console/tasks?task=${x.task_id}`}
                        className="flex items-center gap-3 rounded-md hover:bg-bg"
                      >
                        <PackageSearch
                          aria-hidden
                          size={22}
                          className="shrink-0 text-status-blocked"
                        />
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate text-label font-semibold">
                            {lt(x.item, locale)}
                          </span>
                          <span className="text-caption text-text-secondary">
                            {x.task_code}
                            {x.status === 'ordered' ? ` · ${t('requests.ordered')}` : ''}
                          </span>
                        </span>
                        <span className="text-label font-bold tabular-nums text-status-blocked">
                          {fmt.number(x.qty)} {unitLabel(x.unit_id)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}

          {modules.attendance && (
            <Card as="section" aria-labelledby="att" className="flex flex-col gap-3 p-4">
              <h2 id="att" className="flex items-center justify-between text-card-title font-bold">
                {t('console.overview.attendance')}
                {s && (
                  <span className="text-label tabular-nums text-text-secondary">
                    {fmt.number(s.present)}/{fmt.number(s.expected)}
                  </span>
                )}
              </h2>
              {s && (
                <div
                  role="meter"
                  aria-valuemin={0}
                  aria-valuemax={Math.max(1, s.expected)}
                  aria-valuenow={s.present}
                  aria-label={t('kpi.present')}
                  className="h-3 overflow-hidden rounded-full bg-bg"
                >
                  <div
                    className="h-full rounded-full bg-status-ready"
                    style={{
                      width: `${Math.min(100, (s.present / Math.max(1, s.expected)) * 100)}%`,
                    }}
                  />
                </div>
              )}
              <Link href="/console/attendance" className="text-label font-semibold text-primary">
                {t('console.overview.openAttendance')}
              </Link>
            </Card>
          )}

          {s && (s.escalations > 0 || s.overrides > 0 || s.flagged > 0) && (
            <Card
              as="section"
              aria-labelledby="today-notes"
              className="flex flex-col gap-2 p-4 text-label"
            >
              <h2 id="today-notes" className="text-card-title font-bold">
                {t('console.overview.todayNotes')}
              </h2>
              {s.escalations > 0 && (
                <p>{t('console.overview.escalations', { n: s.escalations })}</p>
              )}
              {s.overrides > 0 && <p>{t('console.overview.overrides', { n: s.overrides })}</p>}
              {s.flagged > 0 && (
                <p className="text-status-blocked">
                  {t('console.overview.flagged', { n: s.flagged })}
                </p>
              )}
            </Card>
          )}
        </aside>
      </div>
    </>
  );
}
