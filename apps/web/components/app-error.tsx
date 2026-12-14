'use client';

import { RefreshCw, RotateCcw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Illustration } from '@/components/illustrations';
import { Button } from '@/components/ui/button';
import { StateMessage } from '@/components/ui/primitives';
import { reloadOnce } from '@/lib/app-update';

/**
 * صفحة الخطأ بلغة الشخص بدل "This page couldn't load": أول مرة تعيد التحميل تلقائياً
 * (غالباً ملفات نسخة قديمة بعد النشر)، وإن تكرر الخطأ خلال 30 ثانية تعرض زرّي المحاولة والتحديث.
 */
export function AppErrorView({ reset }: { reset: () => void }) {
  const t = useTranslations('appUpdate');
  const [reloading, setReloading] = useState(false);

  useEffect(() => {
    const id = setTimeout(() => setReloading(reloadOnce()), 0);
    return () => clearTimeout(id);
  }, []);

  if (reloading)
    return (
      <main className="flex min-h-dvh items-center justify-center px-4" aria-busy>
        <p role="status" className="flex items-center gap-2 text-label text-text-secondary">
          <RefreshCw aria-hidden size={20} className="animate-spin text-primary" />
          {t('reloading')}
        </p>
      </main>
    );
  return (
    <main className="flex min-h-dvh items-center justify-center">
      <StateMessage
        illustration={<Illustration name="error" />}
        title={t('errorTitle')}
        body={t('errorBody')}
        action={
          <div className="flex flex-wrap justify-center gap-3">
            <Button size="field" icon={RotateCcw} onClick={reset}>
              {t('retry')}
            </Button>
            <Button
              size="field"
              variant="secondary"
              icon={RefreshCw}
              onClick={() => window.location.reload()}
            >
              {t('reload')}
            </Button>
          </div>
        }
      />
    </main>
  );
}
