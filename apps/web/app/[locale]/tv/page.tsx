'use client';

import type { Tables } from '@tick/db-types';
import { pct } from '@tick/domain';
import type { Locale } from '@tick/i18n';
import {
  AlarmClock,
  Expand,
  Gauge,
  Hourglass,
  OctagonX,
  PackageSearch,
  Play,
  ShieldAlert,
  UsersRound,
  X,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, type ReactNode } from 'react';
import { LogoMark } from '@/components/logo';
import { useSession } from '@/components/session-provider';
import { StatusBadge } from '@/components/status-badge';
import { badgeFor } from '@/components/status';
import { lt, type LocalizedText } from '@/demo/types';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { useFmt, useNow } from '@/lib/format';
import { dayBounds, useOpsSnapshot } from '@/lib/reports';
import { useTableRealtime, useTasks, useUnitNames, type TaskRow } from '@/lib/tasks';
import { useDb } from '@/lib/use-db';

function Tile({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: typeof Gauge;
  label: string;
  value: ReactNode;
  tone?: 'danger' | 'warning' | 'success';
}) {
  return (
    <div
      className={cn(
        'flex flex-col gap-2 rounded-2xl border-2 bg-surface p-5',
        tone === 'danger'
          ? 'border-status-blocked'
          : tone === 'warning'
            ? 'border-status-checking'
            : 'border-border',
      )}
    >
      <span className="flex items-center gap-2 text-body-lg font-semibold text-text-secondary">
        <Icon
          aria-hidden
          size={28}
          className={
            tone === 'danger'
              ? 'text-status-blocked'
              : tone === 'warning'
                ? 'text-status-checking'
                : tone === 'success'
                  ? 'text-status-ready'
                  : undefined
          }
        />
        {label}
      </span>
      <span className="text-[clamp(2.5rem,5vw,4.5rem)] font-bold leading-none tabular-nums">
        {value}
      </span>
    </div>
  );
}

function Column({
  title,
  tone,
  tasks,
  render,
}: {
  title: string;
  tone: string;
  tasks: TaskRow[];
  render: (x: TaskRow) => ReactNode;
}) {
  return (
    <section className="flex min-h-0 flex-col gap-3 rounded-2xl bg-surface p-4">
      <h2 className={cn('flex items-center justify-between text-h2 font-bold', tone)}>
        {title}
        <span className="tabular-nums">{tasks.length}</span>
      </h2>
      <ul className="flex min-h-0 flex-col gap-2 overflow-hidden">
        {tasks.slice(0, 7).map(render)}
      </ul>
    </section>
  );
}

/**
 * وضع غرفة العمليات: شاشة كبيرة داكنة تتحدث لحظياً، تبقى مضاءة، بلا تفاعل مطلوب.
 * ?site= لموقع واحد. الحالة دائماً لون + أيقونة + نص.
 */
export default function OpsRoomPage() {
  return (
    <Suspense>
      <OpsRoom />
    </Suspense>
  );
}

function OpsRoom() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const now = useNow(1000);
  const { session, loading } = useSession();
  const co = session?.company?.id ?? null;
  const site = useSearchParams().get('site');
  const snap = useOpsSnapshot(site);
  const s = snap.data;
  const day = s?.day ?? null;
  const tasks = useTasks(day && `tv:${day}:${site ?? 'all'}`, (q) => {
    const [from, to] = dayBounds(day!);
    let x = (
      q as unknown as {
        gte: (
          c: string,
          v: string,
        ) => { lt: (c: string, v: string) => { eq: (c: string, v: string) => unknown } };
      }
    )
      .gte('due_at', from)
      .lt('due_at', to);
    if (site) x = x.eq('site_id', site) as never;
    return x;
  });
  const unitLabel = useUnitNames();
  const siteRow = useDb<Pick<Tables<'sites'>, 'name'>>(site && `site-name:${site}`, (db) =>
    db.from('sites').select('name').eq('id', site!).single(),
  );
  useTableRealtime('tasks', co, () => {
    snap.reload();
    tasks.reload();
  });
  useTableRealtime('shortage_requests', co, snap.reload);
  useEffect(() => {
    const id = setInterval(() => {
      snap.reload();
      tasks.reload();
    }, 30_000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // داكن دائماً، والشاشة تبقى مضاءة
  useEffect(() => {
    const root = document.documentElement;
    const prev = root.dataset.theme;
    root.dataset.theme = 'dark';
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (k: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    const acquire = () =>
      void nav.wakeLock
        ?.request('screen')
        .then((l) => (lock = l))
        .catch(() => undefined);
    acquire();
    const onVisible = () => document.visibilityState === 'visible' && acquire();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      if (prev) root.dataset.theme = prev;
      else delete root.dataset.theme;
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release();
    };
  }, []);

  if (!loading && !session) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-bg p-8 text-body-lg">
        <Link href="/login" className="text-primary underline">
          {t('login.title')}
        </Link>
      </main>
    );
  }

  const rows = (tasks.data ?? []).filter((x) => x.status !== 'cancelled');
  const nowMs = now.getTime();
  const blocked = rows.filter((x) => x.status === 'blocked');
  const atRisk = rows.filter(
    (x) =>
      ['new', 'checking', 'ready'].includes(x.status) &&
      new Date(x.due_at).getTime() < nowMs + 2 * 3_600_000,
  );
  const running = rows.filter((x) => x.status === 'in_progress');
  const waiting = rows.filter((x) => x.status === 'pending_approval');
  const onTime = s ? pct(s.on_time, s.started) : null;
  const title = (x: TaskRow) => lt(x.title as LocalizedText, locale);

  const item = (x: TaskRow, extra: ReactNode) => {
    const late =
      new Date(x.due_at).getTime() < nowMs &&
      ['new', 'checking', 'blocked', 'ready'].includes(x.status);
    return (
      <li key={x.id} className="flex flex-col gap-1 rounded-xl border border-border p-3">
        <span className="flex items-center gap-2">
          <StatusBadge status={badgeFor(x.status)} />
          {late && <StatusBadge status="late" />}
          <span className="ms-auto text-label tabular-nums text-text-secondary">
            {fmt.time(x.due_at)}
          </span>
        </span>
        <span className="truncate text-body-lg font-bold">
          {x.code} · {title(x)}
        </span>
        {extra}
      </li>
    );
  };

  return (
    <main className="flex h-dvh flex-col gap-4 overflow-hidden bg-bg p-6 text-text">
      <header className="flex items-center gap-4">
        <LogoMark size={44} />
        <div className="flex min-w-0 flex-col">
          <span className="text-h1 font-bold">
            {session?.company ? lt(session.company.name as LocalizedText, locale) : ''}
          </span>
          <span className="text-body text-text-secondary">
            {siteRow.data
              ? lt(siteRow.data.name as LocalizedText, locale)
              : t('console.tv.allSites')}{' '}
            · {fmt.dateLong(now.toISOString())} · {fmt.hijri(now.toISOString())}
          </span>
        </div>
        <span className="ms-auto inline-flex items-center gap-2 text-body font-semibold text-status-ready">
          <span className="size-3 animate-pulse rounded-full bg-status-ready" aria-hidden />
          {t('console.live')}
        </span>
        <span className="text-[clamp(2rem,4vw,3.5rem)] font-bold tabular-nums" aria-live="off">
          {new Intl.DateTimeFormat('en-GB', {
            hour: '2-digit',
            minute: '2-digit',
            timeZone: 'Asia/Riyadh',
          }).format(now)}
        </span>
        <button
          type="button"
          onClick={() =>
            document.fullscreenElement
              ? void document.exitFullscreen()
              : void document.documentElement.requestFullscreen().catch(() => undefined)
          }
          aria-label={t('console.tv.fullscreen')}
          className="inline-flex size-12 items-center justify-center rounded-xl border border-border hover:bg-surface"
        >
          <Expand aria-hidden size={24} />
        </button>
        <Link
          href="/console/overview"
          aria-label={t('console.tv.exit')}
          className="inline-flex size-12 items-center justify-center rounded-xl border border-border hover:bg-surface"
        >
          <X aria-hidden size={24} />
        </Link>
      </header>

      <section
        aria-label={t('console.overview.kpis')}
        className="grid grid-cols-3 gap-4 xl:grid-cols-6"
      >
        <Tile
          icon={Play}
          label={t('kpi.completed')}
          value={s ? `${fmt.number(s.completed)}/${fmt.number(s.total)}` : '—'}
          tone="success"
        />
        <Tile
          icon={Gauge}
          label={t('kpi.onTime')}
          value={onTime === null ? '—' : `${fmt.number(onTime)}%`}
        />
        <Tile
          icon={OctagonX}
          label={t('kpi.blocked')}
          value={s ? fmt.number(s.blocked) : '—'}
          tone={s?.blocked ? 'danger' : undefined}
        />
        <Tile
          icon={AlarmClock}
          label={t('kpi.late')}
          value={s ? fmt.number(s.late) : '—'}
          tone={s?.late ? 'danger' : undefined}
        />
        <Tile
          icon={UsersRound}
          label={t('kpi.present')}
          value={s ? `${fmt.number(s.present)}/${fmt.number(s.expected)}` : '—'}
          tone={s && s.present < s.expected ? 'warning' : undefined}
        />
        <Tile
          icon={PackageSearch}
          label={t('kpi.shortages')}
          value={s ? fmt.number(s.shortages) : '—'}
          tone={s?.shortages ? 'warning' : undefined}
        />
      </section>

      <div className="grid min-h-0 flex-1 grid-cols-2 gap-4 xl:grid-cols-4">
        <Column
          title={t('status.blocked')}
          tone="text-status-blocked"
          tasks={blocked}
          render={(x) =>
            item(
              x,
              <span className="flex flex-wrap gap-x-3 text-label text-status-blocked">
                {x.task_requirements
                  .filter((r) => r.state === 'missing')
                  .slice(0, 2)
                  .map((r, i) => (
                    <span key={i} className="inline-flex items-center gap-1">
                      <OctagonX aria-hidden size={14} />
                      {r.kind === 'material' && r.shortage
                        ? `${t('console.company.reqTypes.material')}: ${fmt.number(r.shortage)} ${unitLabel(r.items?.unit_id)}`
                        : t(`console.company.reqTypes.${r.kind as 'material'}`)}
                    </span>
                  ))}
              </span>,
            )
          }
        />
        <Column
          title={t('console.tv.atRisk')}
          tone="text-status-checking"
          tasks={atRisk}
          render={(x) =>
            item(
              x,
              <span className="inline-flex items-center gap-1 text-label text-status-checking">
                <ShieldAlert aria-hidden size={14} />
                {t('console.tv.dueIn', {
                  duration: fmt.duration(
                    Math.max(0, (new Date(x.due_at).getTime() - nowMs) / 60_000),
                  ),
                })}
              </span>,
            )
          }
        />
        <Column
          title={t('status.inProgress')}
          tone="text-status-in-progress"
          tasks={running}
          render={(x) => {
            const done = x.task_steps.filter((st) => st.status === 'done').length;
            const total = Math.max(1, x.task_steps.length);
            return item(
              x,
              <span className="flex items-center gap-2">
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-bg" aria-hidden>
                  <span
                    className="block h-full rounded-full bg-status-in-progress"
                    style={{ width: `${(done / total) * 100}%` }}
                  />
                </span>
                <span className="text-label tabular-nums">
                  {t('run.stepOf', { current: done, total })}
                </span>
              </span>,
            );
          }}
        />
        <Column
          title={t('status.pendingApproval')}
          tone="text-status-pending-approval"
          tasks={waiting}
          render={(x) =>
            item(
              x,
              x.submitted_at && (
                <span className="inline-flex items-center gap-1 text-label text-text-secondary">
                  <Hourglass aria-hidden size={14} />
                  {t('console.tv.waitingFor', {
                    duration: fmt.duration((nowMs - new Date(x.submitted_at).getTime()) / 60_000),
                  })}
                </span>
              ),
            )
          }
        />
      </div>
    </main>
  );
}
