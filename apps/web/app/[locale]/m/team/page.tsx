'use client';

import { ChainsToday } from '@/components/chain-strip';
import type { Locale } from '@tick/i18n';
import { DEFAULT_ATTENDANCE_METHODS, type AttendanceMethods } from '@tick/domain';
import { ChevronLeft, Flag, MapPinned, QrCode } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { NotificationBell } from '@/components/notification-bell';
import { FieldShell, SyncIndicator } from '@/components/field/field-shell';
import { LiveTaskCard } from '@/components/field/live-task';
import { AttendanceQrDialog } from '@/components/field/qr-live';
import { Illustration } from '@/components/illustrations';
import { TeamCommsLinks } from '@/components/comms/links';
import { JoinRequests } from '@/components/join-requests';
import { Button } from '@/components/ui/button';
import { useSession } from '@/components/session-provider';
import { ChipGroup } from '@/components/ui/forms';
import { Avatar, Skeleton, StateMessage } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { Link } from '@/i18n/navigation';
import { useNow } from '@/lib/format';
import { useModules } from '@/lib/modules';
import { useTasks, useUnitNames } from '@/lib/tasks';
import { useDb } from '@/lib/use-db';

type Filter = 'all' | 'blocked' | 'ready' | 'in_progress' | 'pending_approval' | 'done';

const MATCH: Record<Filter, (s: string) => boolean> = {
  all: (s) => s !== 'cancelled',
  blocked: (s) => s === 'blocked' || s === 'checking' || s === 'new',
  ready: (s) => s === 'ready',
  in_progress: (s) => s === 'in_progress',
  pending_approval: (s) => s === 'pending_approval',
  done: (s) => s === 'completed',
};
const WEIGHT: Record<string, number> = {
  blocked: 0,
  checking: 1,
  new: 2,
  ready: 3,
  in_progress: 4,
  pending_approval: 5,
  completed: 6,
  cancelled: 7,
};

/** المشرف — الفريق (البرومبت §10.7.8) من القاعدة: فلتر بالحالات مع الأعداد، بطاقات بالمنفذ والحلقة، عمودان في التابلت. */
export default function TeamPage() {
  return (
    <Suspense>
      <TeamScreen />
    </Suspense>
  );
}

function TeamScreen() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const now = useNow();
  const params = useSearchParams();
  const { session } = useSession();
  const membership = session?.memberships.find((m) => m.id === session.claims.membership_id);
  const site = membership?.site_id ?? null;
  const tasks = useTasks(site && `site:${site}`, (q) =>
    (q as unknown as { eq: (c: string, v: string) => unknown }).eq('site_id', site!),
  );
  const crew = useDb<
    Array<{ user_id: string; profiles: { full_name: unknown }; roles: { key: string } }>
  >(
    site && `crew:${site}`,
    (db) =>
      db
        .from('memberships')
        .select('user_id, profiles(full_name), roles(key)')
        .eq('site_id', site!)
        .eq('active', true) as never,
  );
  const unitLabel = useUnitNames();
  const modules = useModules();
  const [filter, setFilter] = useState<Filter[]>([(params.get('f') as Filter) ?? 'all']);
  // باركود الحضور: يظهر هنا أيضاً لأن لوحة الميدان لا تفتح والدوامات مطفأة
  const methods = {
    ...DEFAULT_ATTENDANCE_METHODS,
    ...(session?.settings as { attendance?: { methods?: Partial<AttendanceMethods> } } | null)
      ?.attendance?.methods,
  };
  const canQr = useDb<boolean>(
    modules.attendance && methods.qr !== 'off' && site ? `can-att-qr:${site}` : null,
    (db) => db.rpc('i_can', { perm: 'attendance.manage' }),
  );
  const [qr, setQr] = useState(false);

  const all = [...(tasks.data ?? [])].sort(
    (a, b) => WEIGHT[a.status]! - WEIGHT[b.status]! || a.due_at.localeCompare(b.due_at),
  );
  const shown = all.filter((x) => MATCH[filter[0]!](x.status));
  const workers = (crew.data ?? []).filter(
    (m) => m.roles.key === 'worker' || m.roles.key.startsWith('custom_'),
  );
  const flagged = all.filter((x) => x.flagged).length;

  return (
    <FieldShell
      live
      wide
      hero={
        <header className="flex flex-col gap-4 pt-2">
          <div className="flex items-center justify-between">
            <h1 className="text-h1 font-bold">{t('nav.team')}</h1>
            <span className="flex items-center gap-1">
              <SyncIndicator />
              <NotificationBell surface="field" />
            </span>
          </div>
          {workers.length > 0 && (
            <ul className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1" aria-label={t('team.crew')}>
              {workers.map((p) => {
                const name = lt(p.profiles.full_name as LocalizedText, locale);
                return (
                  <li
                    key={p.user_id}
                    className="flex w-20 shrink-0 flex-col items-center gap-1 text-center"
                  >
                    <Avatar name={name} size={52} />
                    <span className="line-clamp-1 text-caption">{name.split(' ')[0]}</span>
                  </li>
                );
              })}
            </ul>
          )}
          <ChipGroup
            label={t('team.filter')}
            value={filter}
            onChange={(v) => setFilter(v as Filter[])}
            options={(
              ['all', 'blocked', 'ready', 'in_progress', 'pending_approval', 'done'] as Filter[]
            ).map((f) => ({
              value: f,
              label: t(`team.filters.${f}`),
              count: all.filter((x) => MATCH[f](x.status)).length,
            }))}
          />
        </header>
      }
    >
      <JoinRequests surface="field" />
      <ChainsToday compact />
      {canQr.data && site && (
        <Button size="field" variant="secondary" icon={QrCode} onClick={() => setQr(true)}>
          {t('fieldOps.qr.show')}
        </Button>
      )}
      {qr && site && <AttendanceQrDialog site={site} onClose={() => setQr(false)} />}
      <TeamCommsLinks />
      {modules.shifts && (
        <Link
          href="/m/field"
          className="flex items-center gap-3 rounded-xl border border-border bg-surface p-4 shadow-sm"
        >
          <MapPinned aria-hidden size={24} className="shrink-0 text-primary" />
          <span className="flex flex-1 flex-col">
            <span className="text-label font-bold">{t('fieldOps.mobileEntry')}</span>
            <span className="text-caption text-text-secondary">
              {t('fieldOps.mobileEntryHint')}
            </span>
          </span>
          <ChevronLeft aria-hidden size={20} className="text-text-tertiary ltr:rotate-180" />
        </Link>
      )}
      {flagged > 0 && (
        <Link
          href="/m/approvals"
          className="flex items-center gap-3 rounded-xl border border-status-blocked bg-status-blocked-subtle p-4 text-label font-semibold text-status-blocked"
        >
          <Flag aria-hidden size={22} />
          {t('team.readingAlert', { count: flagged })}
        </Link>
      )}
      {!tasks.data ? (
        <div className="grid gap-3 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-32 rounded-xl" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <StateMessage illustration={<Illustration name="team" />} title={t('team.empty')} />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {shown.map((task) => (
            <li key={task.id}>
              <LiveTaskCard task={task} now={now} showAssignee unitLabel={unitLabel} />
            </li>
          ))}
        </ul>
      )}
    </FieldShell>
  );
}
