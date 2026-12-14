'use client';

import {
  contractStage,
  daysBetween,
  riyadhDay,
  selectCompanies,
  type CompanyFilter,
} from '@tick/domain';
import type { Locale } from '@tick/i18n';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { Suspense, useMemo, useState } from 'react';
import { PageHeader } from '@/components/console/console-shell';
import { DataTable, type Column } from '@/components/console/data-table';
import { Illustration } from '@/components/illustrations';
import { CompanyStatus } from '@/components/platform/bits';
import { ChipGroup, SearchInput } from '@/components/ui/forms';
import { Skeleton, StateMessage } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { useRouter } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { useFmt } from '@/lib/format';
import type { PlatformCompany } from '@/lib/platform';
import { useDb } from '@/lib/use-db';

const FILTERS: CompanyFilter[] = ['all', 'active', 'suspended', 'inactive', 'ending'];

/** جدول الشركات: بحث وتصفية (الحالة، النشاط، نهاية العقد) وفرز بأي عمود. */
export default function PlatformCompaniesPage() {
  return (
    <Suspense>
      <Companies />
    </Suspense>
  );
}

function Companies() {
  const t = useTranslations('platform');
  const tw = useTranslations('wizard');
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const router = useRouter();
  const params = useSearchParams();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<CompanyFilter>(
    FILTERS.includes(params.get('f') as CompanyFilter) ? (params.get('f') as CompanyFilter) : 'all',
  );
  const list = useDb<PlatformCompany[]>(
    'platform-companies',
    (db) => db.rpc('platform_companies') as never,
  );
  const now = useMemo(() => new Date(), []);
  const today = riyadhDay(now);
  const name = (c: PlatformCompany) => lt(c.name as LocalizedText, locale);

  const rows = useMemo(
    () =>
      list.data
        ? selectCompanies(list.data, {
            query,
            filter,
            sort: 'created',
            desc: true,
            now,
            nameOf: name,
          })
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- الاسم يتبع اللغة فقط
    [list.data, query, filter, now, locale],
  );

  const columns: Column<PlatformCompany>[] = [
    {
      id: 'name',
      header: t('companies.cols.name'),
      sort: name,
      csv: name,
      cell: (c) => (
        <span className="flex flex-col">
          <span className="font-semibold">{name(c)}</span>
          <span className="text-caption text-text-secondary">{tw(`types.${c.business_type}`)}</span>
        </span>
      ),
    },
    {
      id: 'status',
      header: t('companies.cols.status'),
      sort: (c) => c.status,
      csv: (c) => c.status,
      cell: (c) => <CompanyStatus status={c.status} />,
    },
    {
      id: 'seats',
      header: t('companies.cols.seats'),
      numeric: true,
      sort: (c) => (c.seat_limit ? c.seats_used / c.seat_limit : 0),
      csv: (c) => `${c.seats_used}/${c.seat_limit ?? ''}`,
      cell: (c) => (
        <span
          className={cn(
            'tabular-nums',
            c.seat_limit !== null &&
              c.seats_used >= c.seat_limit &&
              'font-bold text-status-blocked',
          )}
        >
          {c.seat_limit === null
            ? t('seatsNoLimit', { used: c.seats_used })
            : t('seats', { used: c.seats_used, limit: c.seat_limit })}
        </span>
      ),
    },
    {
      id: 'active7d',
      header: t('companies.cols.active7d'),
      numeric: true,
      sort: (c) => c.active_7d,
      csv: (c) => c.active_7d,
      cell: (c) => fmt.number(c.active_7d),
    },
    {
      id: 'today',
      header: t('companies.cols.today'),
      numeric: true,
      sort: (c) => c.tasks_today,
      csv: (c) => `${c.done_today}/${c.tasks_today}`,
      cell: (c) => t('companies.todayValue', { done: c.done_today, total: c.tasks_today }),
    },
    {
      id: 'late',
      header: t('companies.cols.late'),
      numeric: true,
      sort: (c) => c.late,
      csv: (c) => c.late,
      cell: (c) => (
        <span className={cn('tabular-nums', c.late > 0 && 'font-bold text-status-blocked')}>
          {fmt.number(c.late)}
        </span>
      ),
    },
    {
      id: 'activity',
      header: t('companies.cols.activity'),
      sort: (c) => c.last_activity ?? '',
      csv: (c) => c.last_activity ?? '',
      cell: (c) => (c.last_activity ? fmt.ago(c.last_activity, now) : t('companies.never')),
    },
    {
      id: 'contract',
      header: t('companies.cols.contract'),
      sort: (c) => c.contract_ends ?? '9999-12-31',
      csv: (c) => c.contract_ends ?? '',
      cell: (c) => {
        if (!c.contract_ends)
          return <span className="text-text-tertiary">{t('companies.noEnd')}</span>;
        const stage = contractStage(c.contract_ends, today);
        const days = daysBetween(today, c.contract_ends);
        return (
          <span className="flex flex-col">
            <span>{fmt.date(`${c.contract_ends}T12:00:00Z`)}</span>
            {stage && (
              <span
                className={cn(
                  'text-caption font-semibold',
                  stage.kind === 'ended' || days <= 7
                    ? 'text-status-blocked'
                    : 'text-status-checking',
                )}
              >
                {stage.kind === 'ended' ? t('companies.ended') : t('companies.daysLeft', { days })}
              </span>
            )}
          </span>
        );
      },
    },
    {
      id: 'support',
      header: t('companies.cols.support'),
      numeric: true,
      sort: (c) => c.open_support,
      csv: (c) => c.open_support,
      cell: (c) => (
        <span
          className={cn('tabular-nums', c.open_support > 0 && 'font-bold text-status-checking')}
        >
          {fmt.number(c.open_support)}
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader title={t('companies.title')} />
      {!list.data ? (
        <Skeleton className="h-96 rounded-lg" />
      ) : list.data.length === 0 ? (
        <StateMessage
          illustration={<Illustration name="team" />}
          title={t('emptyTitle')}
          body={t('emptyBody')}
        />
      ) : (
        <DataTable
          rows={rows}
          columns={columns}
          getId={(c) => c.id}
          onOpen={(c) => router.push(`/platform/companies/${c.id}`)}
          storageKey="platform-companies"
          exportName="companies"
          empty={
            <p className="p-6 text-center text-text-secondary">{t('companies.emptyFilter')}</p>
          }
          toolbar={
            <div className="flex w-full flex-col gap-3">
              <SearchInput
                label={t('companies.search')}
                placeholder={t('companies.search')}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <ChipGroup
                label={t('companies.filters.label')}
                value={[filter]}
                onChange={(v) => setFilter(v[0] ?? 'all')}
                options={FILTERS.map((f) => ({ value: f, label: t(`companies.filters.${f}`) }))}
              />
            </div>
          }
        />
      )}
    </>
  );
}
