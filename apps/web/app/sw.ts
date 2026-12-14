/// <reference lib="webworker" />
import { defaultCache } from '@serwist/next/worker';
import { LOCALES } from '@tick/i18n';
import type { PrecacheEntry, SerwistGlobalConfig } from 'serwist';
import { ExpirationPlugin, NetworkFirst, Serwist } from 'serwist';
import { flushOutbox, lastUser } from '@/lib/offline/flush';
import { FIELD_PAGES_CACHE, FIELD_PATH, SYNC_TAG, WARM_MESSAGE } from '@/lib/offline/shared';

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    // شاشات الجوال: من الشبكة أولاً، والنسخة المحفوظة إن انقطعت (الأنفاق والمواقع البعيدة)
    {
      matcher: ({ request, url, sameOrigin }) =>
        sameOrigin && request.mode === 'navigate' && FIELD_PATH.test(url.pathname),
      handler: new NetworkFirst({
        cacheName: FIELD_PAGES_CACHE,
        networkTimeoutSeconds: 4,
        plugins: [new ExpirationPlugin({ maxEntries: 200, maxAgeSeconds: 7 * 24 * 3600 })],
      }),
    },
    ...defaultCache,
  ],
  // صفحة "بدون اتصال" بلغة الصفحة المطلوبة
  fallbacks: {
    entries: LOCALES.map((locale) => ({
      url: `/${locale}/offline`,
      matcher: ({ request }: { request: Request }) =>
        request.destination === 'document' &&
        new URL(request.url).pathname.startsWith(`/${locale}`),
    })),
  },
});

serwist.addEventListeners();

// ── بدون إنترنت ─────────────────────────────────────────────────────
// Background Sync: يرسل الصندوق الصادر حين يعود الاتصال ولو كان التطبيق مغلقاً (أندرويد/كروم)
self.addEventListener('sync', (event) => {
  const e = event as ExtendableEvent & { tag: string };
  if (e.tag !== SYNC_TAG) return;
  e.waitUntil(
    (async () => {
      const user = await lastUser();
      if (!user) return;
      const report = await flushOutbox(user);
      if (report.sent || report.rejected) {
        for (const w of await self.clients.matchAll({ type: 'window' }))
          w.postMessage({ type: 'synced', sent: report.sent });
      }
      // فشل الشبكة: المتصفح يعيد المحاولة لاحقاً بنفسه
      if (report.stopped === 'network') throw new Error('offline');
    })(),
  );
});

// تجهيز شاشات المهام والمحادثات مسبقاً وهناك اتصال، لتفتح في النفق ولو لم تُزر
const warmedAt = new Map<string, number>();
self.addEventListener('message', (event) => {
  const d = event.data as { type?: string; urls?: unknown } | null;
  if (d?.type !== WARM_MESSAGE || !Array.isArray(d.urls)) return;
  event.waitUntil(
    (async () => {
      const cache = await caches.open(FIELD_PAGES_CACHE);
      const now = Date.now();
      const urls = d.urls as unknown[];
      await Promise.all(
        urls.slice(0, 60).map(async (u) => {
          if (typeof u !== 'string') return;
          const url = new URL(u, self.location.origin);
          if (url.origin !== self.location.origin || !FIELD_PATH.test(url.pathname)) return;
          if (now - (warmedAt.get(url.href) ?? 0) < 10 * 60_000) return;
          warmedAt.set(url.href, now);
          try {
            const res = await fetch(url.href, {
              credentials: 'same-origin',
              headers: { Accept: 'text/html' },
            });
            if (res.ok && !res.redirected && res.headers.get('content-type')?.includes('text/html'))
              await cache.put(url.href, res);
          } catch {
            warmedAt.delete(url.href);
          }
        }),
      );
    })(),
  );
});

// ── إشعارات الجوال ─────────────────────────────────────────────
type PushPayload = {
  title: string;
  body: string;
  url: string;
  tag: string | null;
  urgent: boolean;
  kind: string;
  data: { conversation: string | null; message: number | null };
};

self.addEventListener('push', (event) => {
  if (!event.data) return;
  let p: PushPayload;
  try {
    p = event.data.json() as PushPayload;
  } catch {
    return;
  }
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      // المحادثة مفتوحة أمام الشخص: لا إشعار، والصفحة تصدر الصوت إن كان عاجلاً
      const viewing = windows.find(
        (w) => w.visibilityState === 'visible' && new URL(w.url).pathname.endsWith(p.url),
      );
      for (const w of windows) w.postMessage({ type: 'push', urgent: p.urgent, kind: p.kind });
      // وصلت الجهاز: علامة التسليم للمرسل (بجلسة المستخدم)
      if (p.kind === 'message' || p.kind === 'mention') {
        void fetch('/api/chat/delivered', { method: 'POST', credentials: 'include' }).catch(
          () => undefined,
        );
      }
      if (viewing) return;
      const locale =
        /^\/(ar|en|ur|bn|id)\//.exec(
          new URL(windows[0]?.url ?? self.location.href).pathname,
        )?.[1] ?? 'ar';
      await self.registration.showNotification(p.title, {
        body: p.body,
        tag: p.tag ?? undefined,
        data: { url: `/${locale}${p.url}` },
        icon: '/icons/icon-192.png',
        requireInteraction: p.urgent,
        // الاهتزاز له مرادف بصري دائماً: الإشعار نفسه
        ...({ vibrate: p.urgent ? [200, 100, 200, 100, 400] : [80] } as NotificationOptions),
      });
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data as { url?: string } | null)?.url ?? '/';
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = windows.find((w) => 'focus' in w);
      if (open) {
        await open.navigate(url).catch(() => undefined);
        await open.focus();
      } else {
        await self.clients.openWindow(url);
      }
    })(),
  );
});
