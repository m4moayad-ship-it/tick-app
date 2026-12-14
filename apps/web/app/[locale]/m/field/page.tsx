'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { FieldBoard, RequestsInbox } from '@/components/field/board';
import { FieldShell, SyncIndicator } from '@/components/field/field-shell';
import { NotificationBell } from '@/components/notification-bell';
import { useSession } from '@/components/session-provider';
import { ChipGroup } from '@/components/ui/forms';
import { Skeleton } from '@/components/ui/primitives';

type Tab = 'board' | 'requests';

/** المشرف من الجوال: اللوحة الحية للموقع وطلبات الموظفين. */
export default function FieldBoardPage() {
  const t = useTranslations('fieldOps');
  const { session } = useSession();
  const membership = session?.memberships.find((m) => m.id === session.claims.membership_id);
  const site = membership?.site_id ?? null;
  const [tab, setTab] = useState<Tab[]>(['board']);
  return (
    <FieldShell
      live
      wide
      hero={
        <header className="flex flex-col gap-4 pt-2">
          <div className="flex items-center justify-between">
            <div className="flex flex-col gap-1">
              <h1 className="text-h1 font-bold">{t('mobileEntry')}</h1>
              <p className="text-body text-text-secondary">{t('mobileEntryHint')}</p>
            </div>
            <span className="flex items-center gap-1">
              <SyncIndicator />
              <NotificationBell surface="field" />
            </span>
          </div>
          <ChipGroup
            label={t('title')}
            value={tab}
            onChange={setTab}
            options={(['board', 'requests'] as const).map((x) => ({
              value: x,
              label: t(`tabs.${x}`),
            }))}
          />
        </header>
      }
    >
      {!site ? (
        <Skeleton className="h-96 rounded-xl" />
      ) : tab[0] === 'board' ? (
        <FieldBoard site={site} wide />
      ) : (
        <RequestsInbox site={site} />
      )}
    </FieldShell>
  );
}
