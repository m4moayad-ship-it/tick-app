'use client';

import { WifiOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useOnline } from './use-online';

/** شريط "بدون اتصال" الزعفراني تحت العنوان (البرومبت §10.5 و§10.9). */
export function OfflineBanner() {
  const online = useOnline();
  const t = useTranslations('common');
  if (online) return null;
  return (
    <div
      role="status"
      className="flex min-h-12 items-center justify-center gap-2 bg-offline-bg px-4 text-label font-semibold text-offline-text"
    >
      <WifiOff aria-hidden size={20} className="text-offline-icon" />
      {t('offline')}
    </div>
  );
}
