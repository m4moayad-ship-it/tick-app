'use client';

import { platformAlerts, type PlatformAlert, type PlatformHealth } from '@tick/domain';
import type { Locale } from '@tick/i18n';
import {
  AlarmClock,
  Building2,
  CheckCheck,
  ChevronLeft,
  LifeBuoy,
  UserRoundCheck,
  UsersRound,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { PageHeader } from '@/components/console/console-shell';
import { KpiCard } from '@/components/kpi';
import { LevelTag, Meter, useBytes } from '@/components/platform/bits';
import { PlatformNotices } from '@/components/platform/notices';
import { Card, SectionTitle, Skeleton } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { Link } from '@/i18n/navigation';
import { useFmt } from '@/lib/format';
import type { PlatformCompany } from '@/lib/platform';
import { useDb } from '@/lib/use-db';

interface Overview {
  active: number;
  suspended: number;
  staff: number;
  seats: number | null;
  staff_limited: number;
  active_today: number;
  tasks_today: number;
  done_today: number;
  late: number;
  open_support: number;
}

interface Health extends PlatformHealth {
  companies: Array<{ id: string; name: LocalizedText; db_bytes: number; files_bytes: number }>;
}

/** نظرة عامة: مؤشرات كل الشركات، السعة المجانية، والتنبيهات الأخطر أولاً. */
export default function PlatformOverviewPage() {
  const t = useTranslations('platform');
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const bytes = useBytes();
  const ov = useDb<Overview>('platform-overview', (db) => db.rpc('platform_overview') as never);
  const list = useDb<PlatformCompany[]>(
    'platform-companies',
    (db) => db.rpc('platform_companies') as never,
  );
  const health = useDb<Health>('platform-health', (db) => db.rpc('platform_health') as never);
  const alerts = useMemo(
    () => (list.data ? platformAlerts(list.data, health.data, new Date()) : null),
    [list.data, health.data],
  );
  const nameOf = (id: string) => {
    const c = list.data?.find((x) => x.id === id);
    return c ? lt(c.name as LocalizedText, locale) : '';
  };

  const o = ov.data;
  return (
    <>
      <PageHeader title={t('nav.overview')} />
      <PlatformNotices />
      {!o ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-32 rounded-lg" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
          <KpiCard
            label={t('overview.activeCompanies')}
            value={fmt.number(o.active)}
            sub={t('overview.suspendedSub', { count: o.suspended })}
            icon={Building2}
            href="/platform/companies"
          />
          <KpiCard
            label={t('overview.staff')}
            value={fmt.number(o.staff)}
            sub={
              o.seats
                ? t('overview.staffSub', { used: o.staff_limited, limit: o.seats })
                : t('overview.staffNoLimit')
            }
            icon={UsersRound}
            href="/platform/companies"
          />
          <KpiCard
            label={t('overview.activeToday')}
            value={fmt.number(o.active_today)}
            sub={t('overview.activeTodaySub')}
            icon={UserRoundCheck}
            tone="success"
            href="/platform/companies"
          />
          <KpiCard
            label={t('overview.doneToday')}
            value={fmt.number(o.done_today)}
            sub={t('overview.doneTodaySub', { done: o.done_today, total: o.tasks_today })}
            icon={CheckCheck}
            tone="success"
            href="/platform/companies"
          />
          <KpiCard
            label={t('overview.late')}
            value={fmt.number(o.late)}
            sub={t('overview.lateSub')}
            icon={AlarmClock}
            tone={o.late > 0 ? 'danger' : 'neutral'}
            href="/platform/companies"
          />
          <KpiCard
            label={t('overview.support')}
            value={fmt.number(o.open_support)}
            sub={t('overview.supportSub')}
            icon={LifeBuoy}
            tone={o.open_support > 0 ? 'warning' : 'neutral'}
            href="/platform/support"
          />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="flex flex-col gap-3 p-4 lg:col-span-3">
          <SectionTitle>{t('overview.alerts')}</SectionTitle>
          {!alerts ? (
            <Skeleton className="h-40" />
          ) : alerts.length === 0 ? (
            <p className="text-body text-text-secondary">{t('overview.noAlerts')}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {alerts.map((a, i) => (
                <li key={i}>
                  <AlertRow alert={a} company={'companyId' in a ? nameOf(a.companyId) : ''} />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="flex flex-col gap-5 p-4 lg:col-span-2">
          <SectionTitle>{t('overview.capacity')}</SectionTitle>
          {!health.data ? (
            <Skeleton className="h-40" />
          ) : (
            <>
              <Meter
                label={t('overview.db')}
                used={health.data.db_bytes}
                limit={health.data.db_limit}
              />
              <Meter
                label={t('overview.files')}
                used={health.data.files_bytes}
                limit={health.data.files_limit}
              />
              <div className="flex flex-col gap-2">
                <p className="text-label font-semibold">{t('overview.perCompany')}</p>
                {health.data.companies.length === 0 ? (
                  <p className="text-caption text-text-secondary">{t('overview.noCompanies')}</p>
                ) : (
                  <ul className="flex flex-col gap-1">
                    {health.data.companies.slice(0, 8).map((c) => (
                      <li key={c.id}>
                        <Link
                          href={`/platform/companies/${c.id}`}
                          className="flex min-h-touch-console items-center justify-between gap-3 rounded-lg px-2 text-label hover:bg-bg"
                        >
                          <span className="truncate">{lt(c.name, locale)}</span>
                          <span className="shrink-0 tabular-nums text-text-secondary">
                            {bytes(c.db_bytes + c.files_bytes)}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-caption text-text-tertiary">{t('overview.estimateNote')}</p>
              </div>
            </>
          )}
        </Card>
      </div>
    </>
  );
}

function AlertRow({ alert: a, company }: { alert: PlatformAlert; company: string }) {
  const t = useTranslations('platform.alerts');
  const text =
    a.kind === 'capacity'
      ? t('capacity', { resource: a.resource, percent: Math.round(a.ratio * 100) })
      : a.kind === 'contract_ending' || a.kind === 'contract_ended'
        ? t(a.kind, { company, days: a.days })
        : a.kind === 'seats_full'
          ? t('seats_full', { company, used: a.used, limit: a.limit })
          : a.kind === 'support'
            ? t('support', { company, count: a.count })
            : t(a.kind, { company });
  const href =
    a.kind === 'capacity'
      ? '/platform'
      : a.kind === 'support'
        ? '/platform/support'
        : `/platform/companies/${a.companyId}`;
  return (
    <Link
      href={href}
      className="flex min-h-touch-console items-center gap-3 py-2 hover:text-primary"
    >
      <span className="w-20 shrink-0">
        <LevelTag level={a.level} />
      </span>
      <span className="flex-1 text-label">{text}</span>
      <ChevronLeft aria-hidden size={18} className="shrink-0 text-text-tertiary ltr:-scale-x-100" />
    </Link>
  );
}
