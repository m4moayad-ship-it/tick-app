'use client';

import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface BaseProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  closeLabel: string;
}

/**
 * نافذة على عنصر <dialog> الأصلي: حبس التركيز وزر Esc وقارئ الشاشة من المتصفح نفسه.
 * variant="sheet" = لوح سفلي في الجوال (زوايا 24)، ونافذة في المنتصف على الشاشات الكبيرة.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  closeLabel,
  variant = 'dialog',
}: BaseProps & { variant?: 'dialog' | 'sheet' }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onClose={onClose}
      onClick={(e) => {
        // الضغط على الخلفية يغلق
        if (e.target === ref.current) onClose();
      }}
      className={cn(
        'm-auto max-h-[92dvh] w-full overflow-hidden border border-border bg-surface-raised p-0 text-text shadow-lg backdrop:bg-text/40',
        variant === 'sheet'
          ? 'mb-0 max-w-none rounded-t-2xl sm:mb-auto sm:max-w-lg sm:rounded-2xl'
          : 'max-w-md rounded-2xl',
      )}
    >
      <div className="flex max-h-[92dvh] flex-col">
        {variant === 'sheet' && (
          <div
            aria-hidden
            className="mx-auto mt-3 h-1.5 w-12 rounded-full bg-border-strong sm:hidden"
          />
        )}
        <header className="flex items-start gap-3 px-5 pt-5">
          <div className="flex flex-1 flex-col gap-1">
            <h2 id={titleId} className="text-h2 font-bold">
              {title}
            </h2>
            {description && (
              <p id={descId} className="text-body text-text-secondary">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="-me-2 inline-flex size-touch-console shrink-0 items-center justify-center rounded-full text-text-secondary hover:bg-bg"
          >
            <X aria-hidden size={22} />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <footer className="flex flex-col gap-2 border-t border-border px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4">
            {footer}
          </footer>
        )}
      </div>
    </dialog>
  );
}
