'use client';

import { CircleCheck, LoaderCircle, OctagonX, RotateCw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import type { HealthReport } from '@/lib/health';

type State = 'checking' | 'ok' | 'down';

const POLL_MS = 15_000;

export function ServerStatus() {
  const t = useTranslations();
  const [state, setState] = useState<State>('checking');

  const check = useCallback(async () => {
    setState('checking');
    try {
      const res = await fetch('/api/health', { cache: 'no-store' });
      const report = (await res.json()) as HealthReport;
      setState(report.status === 'ok' ? 'ok' : 'down');
    } catch {
      setState('down');
    }
  }, []);

  useEffect(() => {
    // الفحص الأول عند الفتح ثم كل 15 ثانية؛ setState يحدث داخل دالة غير متزامنة لا أثناء العرض.
    const first = setTimeout(check, 0);
    const timer = setInterval(check, POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [check]);

  return (
    <div aria-live="polite" className="flex flex-wrap items-center gap-3">
      {state === 'checking' && (
        <span className="inline-flex items-center gap-2 text-body text-text-secondary">
          <LoaderCircle aria-hidden size={24} className="animate-spin motion-reduce:animate-none" />
          {t('home.serverChecking')}
        </span>
      )}
      {state === 'ok' && (
        <span className="inline-flex items-center gap-2 text-body font-semibold text-status-ready">
          <CircleCheck aria-hidden size={24} />
          {t('home.serverOk')}
        </span>
      )}
      {state === 'down' && (
        <>
          <span className="inline-flex items-center gap-2 text-body font-semibold text-status-blocked">
            <OctagonX aria-hidden size={24} />
            {t('home.serverDown')}
          </span>
          <button
            type="button"
            onClick={check}
            className="inline-flex h-touch-min items-center gap-2 rounded-lg border border-border-input bg-surface px-5 text-label font-semibold text-text hover:bg-bg"
          >
            <RotateCw aria-hidden size={20} />
            {t('common.retry')}
          </button>
        </>
      )}
    </div>
  );
}
