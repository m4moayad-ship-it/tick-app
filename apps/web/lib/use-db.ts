'use client';

import { useEffect, useRef, useState } from 'react';
import { readCache, writeCache } from '@/lib/offline/cache';
import { isNetworkError, SYNCED_EVENT } from '@/lib/offline/outbox';
import { supabaseBrowser } from '@/lib/supabase/client';

type Db = ReturnType<typeof supabaseBrowser>;

/**
 * استعلام بسيط من المتصفح (RLS يحمي البيانات). يعيد التحميل عند تغيّر المفتاح أو عند reload().
 * الأخطاء تُعرض للمستخدم بحالة "خطأ" مع إعادة المحاولة (البرومبت §10.9).
 *
 * offline: يحفظ آخر نتيجة في الجهاز ويعرضها فوراً، وبلا اتصال تبقى هي المعروضة (stale)،
 * ويعيد الجلب عند عودة الاتصال وبعد كل مزامنة.
 */
export function useDb<T>(
  key: string | null,
  query: (
    db: Db,
  ) => PromiseLike<{ data: T | null; error: { message: string; code?: string } | null }>,
  opts?: { offline?: boolean },
) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [stale, setStale] = useState(false);
  const [tick, setTick] = useState(0);
  const offline = Boolean(opts?.offline);
  const hasData = useRef(false);

  // آخر نسخة من الاستعلام؛ المفتاح هو ما يحدد متى نعيد الجلب
  const queryRef = useRef(query);
  useEffect(() => {
    queryRef.current = query;
  });

  useEffect(() => {
    hasData.current = false;
  }, [key]);

  useEffect(() => {
    if (key === null) return;
    let cancelled = false;
    const id = setTimeout(async () => {
      setLoading(true);
      let cached = false;
      if (offline && !hasData.current) {
        const c = await readCache<T>(key);
        if (cancelled) return;
        if (c !== undefined) {
          cached = true;
          hasData.current = true;
          setData(c);
          setStale(true);
        }
      }
      if (offline && !navigator.onLine) {
        setError(hasData.current ? null : 'offline');
        setLoading(false);
        return;
      }
      const res = await Promise.resolve(queryRef.current(supabaseBrowser())).catch(
        (e: unknown) => ({
          data: null,
          error: { message: String(e) },
        }),
      );
      if (cancelled) return;
      if (res.error && offline && isNetworkError(res.error) && (cached || hasData.current)) {
        setError(null);
        setStale(true);
      } else {
        setData(res.data);
        setError(res.error?.message ?? null);
        setStale(false);
        if (!res.error) {
          hasData.current = true;
          if (offline) void writeCache(key, res.data);
        }
      }
      setLoading(false);
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, [key, tick, offline]);

  // بلا اتصال: نعيد الجلب حين يعود، وبعد كل مزامنة (ما أُرسل غيّر البيانات)
  useEffect(() => {
    if (!offline || key === null) return;
    const again = () => setTick((n) => n + 1);
    window.addEventListener('online', again);
    window.addEventListener(SYNCED_EVENT, again);
    return () => {
      window.removeEventListener('online', again);
      window.removeEventListener(SYNCED_EVENT, again);
    };
  }, [offline, key]);

  return { data, error, loading, stale, reload: () => setTick((n) => n + 1) };
}
