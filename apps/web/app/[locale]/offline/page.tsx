import type { Locale } from '@tick/i18n';
import { WifiOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { use } from 'react';
import { LogoMark } from '@/components/logo';

/** الصفحة التي يعرضها عامل الخدمة عند فتح صفحة غير مخزّنة بدون اتصال. */
export default function OfflinePage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = use(params);
  setRequestLocale(locale);
  const t = useTranslations('offlinePage');

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-6 px-4 text-center">
      <LogoMark size={72} />
      <WifiOff aria-hidden size={40} className="text-offline-icon" />
      <h1 className="text-h1 font-bold">{t('title')}</h1>
      <p className="text-body-lg text-text-secondary">{t('body')}</p>
    </main>
  );
}
