'use client';

import type { Tables } from '@tick/db-types';
import type { Locale } from '@tick/i18n';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { PageHeader } from '@/components/console/console-shell';
import { FieldBoard, RequestsInbox } from '@/components/field/board';
import { KiosksTab } from '@/components/field/kiosks';
import { PlanTab } from '@/components/field/plan';
import { MapTab, PointsTab } from '@/components/field/points-map';
import { useSession } from '@/components/session-provider';
import { ChipGroup } from '@/components/ui/forms';
import { Skeleton, StateMessage } from '@/components/ui/primitives';
import { Illustration } from '@/components/illustrations';
import { lt, type LocalizedText } from '@/demo/types';
import { useFmt, useNow } from '@/lib/format';
import { useModules } from '@/lib/modules';
import { riyadhToday } from '@/lib/scheduling';
import { useDb } from '@/lib/use-db';

type Tab = 'board' | 'plan' | 'points' | 'map' | 'requests' | 'kiosks';

/** التشغيل الميداني: اللوحة الحية، التوزيع، النقاط، الخريطة، الطلبات، والأجهزة المشتركة. */
export default function ConsoleFieldPage() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const now = useNow();
  const modules = useModules();
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  const sites = useDb<Tables<'sites'>[]>(co && `sites:${co}`, (db) =>
    db.from('sites').select('*').eq('company_id', co!).order('created_at'),
  );
  const [siteId, setSiteId] = useState<string | null>(null);
  const site = siteId ?? session?.claims.site_id ?? sites.data?.[0]?.id ?? null;
  const today = riyadhToday(now);
  // الشفتات تملك اللوحة والتوزيع والنقاط والطلبات؛ الحضور وحده يكفي للخريطة والأجهزة المشتركة
  const tabs: Tab[] = [
    ...(modules.shifts ? (['board', 'plan', 'points'] as const) : []),
    'map',
    ...(modules.shifts ? (['requests'] as const) : []),
    'kiosks',
  ];
  const [picked, setPicked] = useState<Tab[]>([tabs[0]!]);
  const tab = tabs.includes(picked[0]!) ? picked[0]! : tabs[0]!;

  if (!modules.shifts && !modules.attendance) {
    return (
      <StateMessage
        illustration={<Illustration name="error" />}
        title={t('common.moduleOffTitle')}
        body={t('common.moduleOffBody')}
      />
    );
  }
  return (
    <>
      <PageHeader title={t('fieldOps.title')} description={t('fieldOps.description')} />
      <div className="flex flex-wrap items-center gap-3">
        {(sites.data?.length ?? 0) > 1 && (
          <select
            aria-label={t('fieldOps.site')}
            value={site ?? ''}
            onChange={(e) => setSiteId(e.target.value)}
            className="min-h-touch-console rounded-lg border border-border-input bg-surface px-3 text-label font-semibold"
          >
            {sites.data!.map((s) => (
              <option key={s.id} value={s.id}>
                {lt(s.name as LocalizedText, locale)}
              </option>
            ))}
          </select>
        )}
        <span className="text-label text-text-secondary">{fmt.dateLong(`${today}T09:00:00Z`)}</span>
      </div>
      <ChipGroup
        label={t('fieldOps.title')}
        value={[tab]}
        onChange={setPicked}
        options={tabs.map((x) => ({ value: x, label: t(`fieldOps.tabs.${x}`) }))}
      />
      {!site ? (
        <Skeleton className="h-96 rounded-xl" />
      ) : tab === 'board' ? (
        <FieldBoard key={site} site={site} wide />
      ) : tab === 'plan' ? (
        <PlanTab key={site} site={site} today={today} />
      ) : tab === 'points' ? (
        <PointsTab key={site} site={site} />
      ) : tab === 'map' ? (
        <MapTab key={site} site={site} day={today} />
      ) : tab === 'requests' ? (
        <RequestsInbox key={site} site={site} />
      ) : (
        <KiosksTab key={site} site={site} />
      )}
    </>
  );
}
