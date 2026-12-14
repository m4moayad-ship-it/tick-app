'use client';

import { LogOut, ShieldAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useSession } from '@/components/session-provider';
import { Button } from '@/components/ui/button';
import { useRouter } from '@/i18n/navigation';
import { refreshCompanySession } from '@/lib/onboarding';
import { supabaseBrowser } from '@/lib/supabase/client';

/** شريط ظاهر لمسؤول المنصة أثناء زيارته لشركة: كل ما يفعله يُسجّل باسمه في سجل الشركة. */
export function PlatformVisitBanner() {
  const t = useTranslations('platform');
  const { session } = useSession();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  if (!session?.claims.platform_visit) return null;
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-3 rounded-lg border border-status-late bg-status-late-subtle p-3 text-label font-semibold text-status-late"
    >
      <ShieldAlert aria-hidden size={22} />
      <span className="flex-1">{t('visiting')}</span>
      <Button
        size="compact"
        variant="secondary"
        icon={LogOut}
        loading={busy}
        onClick={async () => {
          setBusy(true);
          await supabaseBrowser().rpc('platform_leave');
          await refreshCompanySession();
          router.replace('/platform');
        }}
      >
        {t('leave')}
      </Button>
    </div>
  );
}
