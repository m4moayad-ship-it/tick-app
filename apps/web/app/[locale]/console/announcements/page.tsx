'use client';

import { Lock } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { AnnouncementAdminList, AnnouncementComposer } from '@/components/comms/announcements';
import { PageHeader } from '@/components/console/console-shell';
import { Card, InlineAlert, SectionTitle, Skeleton } from '@/components/ui/primitives';
import { useCan } from '@/lib/comms';

/** الإعلانات في لوحة التحكم: نشر إعلان، ومن قرأ ومن لم يقرأ، والتذكير والأرشفة */
export default function ConsoleAnnouncementsPage() {
  const t = useTranslations('commsAdmin.ann');
  const can = useCan('announce.manage');
  const [version, setVersion] = useState(0);

  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')} />
      {can.data === undefined || can.data === null ? (
        <Skeleton className="h-64 rounded-xl" />
      ) : !can.data ? (
        <InlineAlert tone="info" icon={Lock} title={t('noPermission')} />
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <Card as="section" aria-labelledby="ann-new" className="flex flex-col gap-4 p-5">
            <SectionTitle id="ann-new">{t('new')}</SectionTitle>
            <AnnouncementComposer onPosted={() => setVersion((v) => v + 1)} />
          </Card>
          <section aria-labelledby="ann-list" className="flex flex-col gap-3">
            <SectionTitle id="ann-list">{t('manage')}</SectionTitle>
            <AnnouncementAdminList key={version} size="console" />
          </section>
        </div>
      )}
    </>
  );
}
