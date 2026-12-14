'use client';

import { RefreshCw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { markEditing, pageIsBusy, reloadOnce } from '@/lib/app-update';

const UPDATE_CHECK_MS = 5 * 60_000;

/**
 * بعد كل نشر: حين يتولى عامل خدمة جديد الصفحة تُعاد مرة واحدة لتأخذ النسخة الجديدة.
 * إن كان الشخص يكتب أو يسجّل صوتاً لا نقطع عليه: تظهر شريحة، والانتقال التالي يتم بتحميل كامل.
 */
export function AppUpdater() {
  const t = useTranslations('appUpdate');
  const [pending, setPending] = useState(false);

  // الكتابة في نموذج = مشغول، حتى يُرسل
  useEffect(() => {
    const onInput = (e: Event) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest('form, [role="dialog"]') || el?.matches('input, textarea, select'))
        markEditing(true);
    };
    const onSubmit = () => setTimeout(() => markEditing(false), 0);
    document.addEventListener('input', onInput, true);
    document.addEventListener('submit', onSubmit, true);
    return () => {
      document.removeEventListener('input', onInput, true);
      document.removeEventListener('submit', onSubmit, true);
    };
  }, []);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const sw = navigator.serviceWorker;
    // أول تفعيل (الصفحة لم يكن لها عامل) ليس تحديثاً
    let hadController = Boolean(sw.controller);
    const onChange = () => {
      if (!hadController) {
        hadController = true;
        return;
      }
      if (pageIsBusy()) setPending(true);
      else if (!reloadOnce()) setPending(true);
    };
    let lastCheck = Date.now();
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastCheck < UPDATE_CHECK_MS)
        return;
      lastCheck = Date.now();
      void sw
        .getRegistration()
        .then((r) => r?.update())
        .catch(() => undefined);
    };
    sw.addEventListener('controllerchange', onChange);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      sw.removeEventListener('controllerchange', onChange);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  // نسخة جديدة تنتظر: الضغط على رابط داخلي يصير تحميلاً كاملاً للصفحة الجديدة
  useEffect(() => {
    if (!pending) return;
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const a = (e.target as HTMLElement | null)?.closest('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank' || a.origin !== window.location.origin) return;
      e.preventDefault();
      window.location.assign(a.href);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [pending]);

  if (!pending) return null;
  return (
    <div
      role="status"
      data-testid="app-update"
      className="fixed inset-x-3 bottom-3 z-50 mx-auto flex max-w-md items-center gap-3 rounded-xl border border-border bg-surface p-3 shadow-lg print:hidden"
    >
      <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-subtle text-primary">
        <RefreshCw aria-hidden size={20} />
      </span>
      <span className="flex flex-1 flex-col">
        <span className="text-label font-semibold">{t('newVersion')}</span>
        <span className="text-caption text-text-secondary">{t('newVersionBody')}</span>
      </span>
      <Button size="compact" variant="tertiary" onClick={() => window.location.reload()}>
        {t('updateNow')}
      </Button>
    </div>
  );
}
