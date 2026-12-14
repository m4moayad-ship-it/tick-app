'use client';

import { Download } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/**
 * زر "ثبّت التطبيق" يظهر فقط عندما يسمح المتصفح بالتثبيت (أندرويد وكروم وإيدج).
 * في آيفون التثبيت من "مشاركة ← إضافة إلى الشاشة الرئيسية"، وشاشة الشرح في المرحلة 2.
 */
export function InstallButton() {
  const t = useTranslations('common');
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setPromptEvent(null);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (!promptEvent) return null;

  return (
    <button
      type="button"
      onClick={async () => {
        await promptEvent.prompt();
        await promptEvent.userChoice;
        setPromptEvent(null);
      }}
      className="inline-flex h-touch-primary w-full items-center justify-center gap-3 rounded-xl bg-primary px-6 text-label font-semibold text-on-primary hover:bg-primary-hover sm:w-auto"
    >
      <Download aria-hidden size={24} />
      {t('installApp')}
    </button>
  );
}
