'use client';

import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import {
  AnnouncementAdminList,
  AnnouncementComposer,
  AnnouncementFeed,
} from '@/components/comms/announcements';
import { FieldShell } from '@/components/field/field-shell';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { SectionTitle } from '@/components/ui/primitives';
import { useCan } from '@/lib/comms';

/** الإعلانات للموظف: يقرأ ويضغط "قرأت". ومن له صلاحية النشر ينشر ويرى من قرأ. */
export default function AnnouncementsPage() {
  const t = useTranslations();
  const can = useCan('announce.manage');
  const [composing, setComposing] = useState(false);
  const [version, setVersion] = useState(0);

  return (
    <FieldShell live title={t('comms.ann.title')}>
      {can.data && (
        <Button size="field" icon={Plus} onClick={() => setComposing(true)}>
          {t('commsAdmin.ann.new')}
        </Button>
      )}
      <AnnouncementFeed />
      {can.data && (
        <section aria-labelledby="ann-manage" className="flex flex-col gap-3">
          <SectionTitle id="ann-manage">{t('commsAdmin.ann.manage')}</SectionTitle>
          <AnnouncementAdminList key={version} />
        </section>
      )}
      <Dialog
        open={composing}
        onClose={() => setComposing(false)}
        variant="sheet"
        title={t('commsAdmin.ann.new')}
        closeLabel={t('common.close')}
      >
        <AnnouncementComposer
          onPosted={() => {
            setVersion((v) => v + 1);
            setComposing(false);
          }}
        />
      </Dialog>
    </FieldShell>
  );
}
