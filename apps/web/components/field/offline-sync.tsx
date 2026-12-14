'use client';

import { useEffect } from 'react';
import { useSession } from '@/components/session-provider';
import { requestSync, SYNCED_EVENT } from '@/lib/offline/outbox';

/**
 * يرسل الصندوق الصادر وهذه الشاشة مفتوحة: عند الفتح، وعودة الاتصال، والرجوع للتطبيق، وكل 30 ثانية.
 * وعامل الخدمة يرسله أيضاً بـ Background Sync ولو أُغلق التطبيق، ويخبر الصفحة لتعيد التحميل.
 */
export function OfflineSync() {
  const { session } = useSession();
  const user = session?.profile.id ?? null;

  useEffect(() => {
    if (!user) return;
    const flush = () => void requestSync(user);
    const onVisible = () => document.visibilityState === 'visible' && flush();
    const onMessage = (e: MessageEvent<{ type?: string }>) => {
      if (e.data?.type === 'synced')
        window.dispatchEvent(new CustomEvent(SYNCED_EVENT, { detail: e.data }));
    };
    flush();
    window.addEventListener('online', flush);
    document.addEventListener('visibilitychange', onVisible);
    navigator.serviceWorker?.addEventListener('message', onMessage);
    const id = setInterval(flush, 30_000);
    return () => {
      window.removeEventListener('online', flush);
      document.removeEventListener('visibilitychange', onVisible);
      navigator.serviceWorker?.removeEventListener('message', onMessage);
      clearInterval(id);
    };
  }, [user]);

  return null;
}
