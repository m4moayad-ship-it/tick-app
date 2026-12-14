'use client';

import { ChainsToday } from '@/components/chain-strip';
import type { Locale } from '@tick/i18n';
import { ChevronDown, MapPin, Play, RotateCw, TriangleAlert } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { AnnouncementBanner } from '@/components/comms/announcements';
import { PerformanceShortCard } from '@/components/comms/performance';
import { NotificationBell } from '@/components/notification-bell';
import { FieldShell, SyncIndicator } from '@/components/field/field-shell';
import { FirstDayCard } from '@/components/field/first-day-card';
import { LiveTaskCard } from '@/components/field/live-task';
import { OfflineNote } from '@/components/field/sync-bits';
import { Illustration } from '@/components/illustrations';
import { useSession } from '@/components/session-provider';
import { Button } from '@/components/ui/button';
import { InlineAlert, SectionTitle, Skeleton, StateMessage } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { Link } from '@/i18n/navigation';
import { useFmt, useNow } from '@/lib/format';
import { warmPages } from '@/lib/offline/outbox';
import { useMyTasks, useUnitNames } from '@/lib/tasks';

/** مهامي (البرومبت §10.7.3) من القاعدة: الحالية، المتوقفة، التالية، والمنجزة اليوم. */
export default function MyTasksPage() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const now = useNow();
  const fmt = useFmt();
  const { session } = useSession();
  const tasks = useMyTasks();
  const unitLabel = useUnitNames();
  const [showDone, setShowDone] = useState(false);

  const mine = (tasks.data ?? []).filter((x) => x.status !== 'cancelled');
  const current = mine.find((x) => x.status === 'in_progress');
  // مهام يوم قادم (تقييم تنبؤي بلا حجز) في قسم مستقل، لا تختلط بمهام اليوم
  const upcoming = mine.filter((x) => x.status === 'new' && x.forecast);
  const blocked = mine.filter((x) => x.status === 'blocked');
  const next = mine.filter(
    (x) => ['new', 'checking', 'ready'].includes(x.status) && !upcoming.includes(x),
  );
  const done = mine.filter((x) => ['completed', 'pending_approval'].includes(x.status));
  // تجهيز شاشات مهامي المفتوحة لتعمل في النفق ولو لم تُفتح
  const openIds = mine
    .filter((x) => !['completed', 'pending_approval'].includes(x.status))
    .map((x) => x.id)
    .join(',');
  useEffect(() => {
    if (!openIds) return;
    warmPages(
      openIds
        .split(',')
        .flatMap((id) => [`/m/tasks/${id}`, `/m/tasks/${id}/run`, `/m/tasks/${id}/done`]),
    );
  }, [openIds]);
  const membership = session?.memberships.find((m) => m.id === session.claims.membership_id);
  const hour = Number(
    new Intl.DateTimeFormat('en', {
      hour: 'numeric',
      hour12: false,
      timeZone: 'Asia/Riyadh',
    }).format(now),
  );
  const firstName = session
    ? (lt(session.profile.full_name as LocalizedText, locale).split(' ')[0] ?? '')
    : '';

  return (
    <FieldShell
      live
      hero={
        <header className="flex flex-col gap-1 pt-2">
          <div className="flex items-center justify-between gap-3">
            <p className="text-label text-text-secondary">
              {fmt.dateLong(now.toISOString())} · {fmt.hijri(now.toISOString())}
            </p>
            <span className="flex items-center gap-1">
              <SyncIndicator />
              <NotificationBell surface="field" />
            </span>
          </div>
          <h1 className="text-h1 font-bold">
            {t(hour < 12 ? 'tasks.morning' : 'tasks.evening', { name: firstName })}
          </h1>
          {membership && (
            <p className="inline-flex items-center gap-1.5 text-label text-text-secondary">
              <MapPin aria-hidden size={18} />
              {lt(membership.sites.name as LocalizedText, locale)}
            </p>
          )}
        </header>
      }
    >
      <AnnouncementBanner />
      <FirstDayCard />
      <ChainsToday compact site={membership?.site_id} />
      <OfflineNote stale={tasks.stale} />
      {tasks.error ? (
        <InlineAlert
          tone="danger"
          icon={TriangleAlert}
          title={t('tasks.loadError')}
          action={
            <Button size="field" variant="secondary" icon={RotateCw} onClick={tasks.reload}>
              {t('common.retry')}
            </Button>
          }
        />
      ) : !tasks.data ? (
        <div className="flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-32 rounded-xl" />
          ))}
        </div>
      ) : mine.length === 0 ? (
        <StateMessage
          illustration={<Illustration name="empty-tasks" />}
          title={t('tasks.empty')}
          body={t('tasks.emptyBody')}
        />
      ) : null}

      {current && (
        <section aria-labelledby="now" className="flex flex-col gap-3">
          <SectionTitle id="now">{t('tasks.now')}</SectionTitle>
          <LiveTaskCard unitLabel={unitLabel} task={current} now={now} />
          <Link
            href={`/m/tasks/${current.id}/run`}
            className="inline-flex min-h-touch-primary items-center justify-center gap-3 rounded-xl bg-primary px-6 text-card-title font-semibold text-on-primary hover:bg-primary-hover"
          >
            <Play aria-hidden size={26} />
            {t('tasks.continue')}
          </Link>
        </section>
      )}

      {blocked.length > 0 && (
        <section aria-labelledby="blocked" className="flex flex-col gap-3">
          <SectionTitle id="blocked" count={blocked.length}>
            <span className="text-status-blocked">{t('tasks.blocked')}</span>
          </SectionTitle>
          <ul className="flex flex-col gap-3">
            {blocked.map((task) => (
              <li key={task.id}>
                <LiveTaskCard unitLabel={unitLabel} task={task} now={now} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {next.length > 0 && (
        <section aria-labelledby="next" className="flex flex-col gap-3">
          <SectionTitle id="next" count={next.length}>
            {t('tasks.next')}
          </SectionTitle>
          <ul className="flex flex-col gap-3">
            {next.map((task) => (
              <li key={task.id}>
                <LiveTaskCard unitLabel={unitLabel} task={task} now={now} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {upcoming.length > 0 && (
        <section aria-labelledby="upcoming" className="flex flex-col gap-3">
          <SectionTitle id="upcoming" count={upcoming.length}>
            {t('tasks.upcoming')}
          </SectionTitle>
          <p className="-mt-1 text-label text-text-secondary">{t('tasks.upcomingHint')}</p>
          <ul className="flex flex-col gap-3">
            {upcoming.map((task) => (
              <li key={task.id}>
                <LiveTaskCard unitLabel={unitLabel} task={task} now={now} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {done.length > 0 && (
        <section aria-labelledby="done" className="flex flex-col gap-3">
          <button
            type="button"
            aria-expanded={showDone}
            aria-controls="done-list"
            onClick={() => setShowDone((v) => !v)}
            className="flex min-h-touch-min items-center justify-between gap-3 rounded-xl px-1 text-start"
          >
            <SectionTitle id="done" count={done.length}>
              {t('tasks.doneToday')}
            </SectionTitle>
            <ChevronDown
              aria-hidden
              size={24}
              className={showDone ? 'rotate-180 transition-transform' : 'transition-transform'}
            />
          </button>
          {showDone && (
            <ul id="done-list" className="flex flex-col gap-3">
              {done.map((task) => (
                <li key={task.id}>
                  <LiveTaskCard unitLabel={unitLabel} task={task} now={now} />
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <PerformanceShortCard />
    </FieldShell>
  );
}
