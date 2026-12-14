'use client';

import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

/**
 * اللوح الجانبي (البرومبت §10.5): التفاصيل تفتح من جهة النهاية والمستخدم لا يفقد مكانه في القائمة.
 * تبويبات اختيارية، وإغلاق بـ Esc.
 */
export function SidePanel({
  open,
  onClose,
  title,
  subtitle,
  tabs,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  tabs?: Array<{ id: string; label: ReactNode; content: ReactNode }>;
  children?: ReactNode;
}) {
  const t = useTranslations('common');
  const titleId = useId();
  const [tab, setTab] = useState(tabs?.[0]?.id);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  const current = tabs?.find((x) => x.id === tab) ?? tabs?.[0];

  return (
    <>
      <button
        type="button"
        aria-label={t('close')}
        onClick={onClose}
        className="fixed inset-0 z-40 bg-text/30 xl:hidden"
      />
      <aside
        role="dialog"
        aria-labelledby={titleId}
        className="fixed inset-y-0 end-0 z-50 flex w-full max-w-xl flex-col border-s border-border bg-surface shadow-lg"
      >
        <header className="flex items-start gap-3 border-b border-border px-5 py-4">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 id={titleId} className="text-h2 font-bold">
              {title}
            </h2>
            {subtitle}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('close')}
            className="inline-flex size-touch-console shrink-0 items-center justify-center rounded-full text-text-secondary hover:bg-bg"
          >
            <X aria-hidden size={22} />
          </button>
        </header>
        {tabs && (
          <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-border px-3">
            {tabs.map((x) => (
              <button
                key={x.id}
                role="tab"
                type="button"
                aria-selected={x.id === current?.id}
                onClick={() => setTab(x.id)}
                className={cn(
                  'min-h-touch-console whitespace-nowrap border-b-2 px-3 text-label font-semibold',
                  x.id === current?.id
                    ? 'border-primary text-primary'
                    : 'border-transparent text-text-secondary hover:text-text',
                )}
              >
                {x.label}
              </button>
            ))}
          </div>
        )}
        <div role={tabs ? 'tabpanel' : undefined} className="flex-1 overflow-y-auto px-5 py-4">
          {current ? current.content : children}
        </div>
      </aside>
    </>
  );
}
