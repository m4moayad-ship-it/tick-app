'use client';

import type { Locale } from '@tick/i18n';
import { Info, Megaphone, TriangleAlert, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { useSession } from '@/components/session-provider';
import { lt, type LocalizedText } from '@/demo/types';
import { cn } from '@/lib/cn';
import { useDb } from '@/lib/use-db';

interface Announcement {
  id: string;
  body: LocalizedText;
  tone: 'info' | 'warning';
}

const KEY = 'tick:announcement-dismissed';

/** إعلان صاحب المنصة لمديري الشركات. الإخفاء تفضيل محلي لكل جهاز. */
export function AnnouncementBanner() {
  const t = useTranslations('announcement');
  const locale = useLocale() as Locale;
  const { session } = useSession();
  const live = session !== null && !session.isDemo && !session.claims.platform_visit;
  const a = useDb<Announcement | null>(
    live ? 'announcement' : null,
    (db) => db.rpc('current_announcement') as never,
  );
  const [hidden, setHidden] = useState<string | null>(null);
  useEffect(() => {
    try {
      const v = localStorage.getItem(KEY);
      if (v) {
        const id = requestAnimationFrame(() => setHidden(v));
        return () => cancelAnimationFrame(id);
      }
    } catch {
      // بلا تخزين: يظهر دائماً
    }
    return undefined;
  }, []);
  const ann = a.data;
  if (!ann || hidden === ann.id) return null;
  const warn = ann.tone === 'warning';
  const Icon = warn ? TriangleAlert : Info;
  return (
    <div
      role="status"
      className={cn(
        'flex items-start gap-3 rounded-lg p-3',
        warn
          ? 'bg-status-checking-subtle text-status-checking'
          : 'bg-status-in-progress-subtle text-status-in-progress',
      )}
    >
      <Icon aria-hidden size={22} className="mt-0.5 shrink-0" />
      <p className="flex flex-1 flex-col gap-0.5">
        <span className="inline-flex items-center gap-1.5 text-caption font-bold">
          <Megaphone aria-hidden size={14} />
          {t('label')}
        </span>
        <span className="text-body text-text">{lt(ann.body, locale)}</span>
      </p>
      <button
        type="button"
        aria-label={t('dismiss')}
        onClick={() => {
          setHidden(ann.id);
          try {
            localStorage.setItem(KEY, ann.id);
          } catch {
            // بلا تخزين
          }
        }}
        className="inline-flex size-touch-console shrink-0 items-center justify-center rounded-lg text-text-secondary hover:bg-surface"
      >
        <X aria-hidden size={20} />
      </button>
    </div>
  );
}
