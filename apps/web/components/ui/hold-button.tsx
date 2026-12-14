'use client';

import type { LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { haptic } from '@/lib/haptics';
import { Button } from './button';
import { Dialog } from './dialog';

/**
 * زر الضغط المطوّل (البرومبت §10.6): 0.7 ثانية مع امتلاء متحرك من جهة البداية،
 * اهتزاز عند النجاح، والإفلات المبكر يلغي. للوحة المفاتيح وقارئ الشاشة: نافذة تأكيد بدل الضغط المطوّل.
 */
const HOLD_MS = 700;

export interface HoldButtonProps {
  label: ReactNode;
  /** نص التلميح تحت الزر، مثل "اضغط مطولاً للبدء". */
  hint?: ReactNode;
  icon?: LucideIcon;
  onConfirm: () => void;
  disabled?: boolean;
  disabledReason?: ReactNode;
  tone?: 'primary' | 'danger';
  confirm: {
    title: ReactNode;
    body?: ReactNode;
    confirmLabel: ReactNode;
    cancelLabel: ReactNode;
    closeLabel: string;
  };
}

export function HoldButton({
  label,
  hint,
  icon: Icon,
  onConfirm,
  disabled,
  disabledReason,
  tone = 'primary',
  confirm,
}: HoldButtonProps) {
  const [progress, setProgress] = useState(0);
  const [holding, setHolding] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const frame = useRef<number | null>(null);
  const done = useRef(false);

  const stop = useCallback(() => {
    if (frame.current) cancelAnimationFrame(frame.current);
    frame.current = null;
    setHolding(false);
    if (!done.current) setProgress(0);
  }, []);

  useEffect(() => stop, [stop]);

  const begin = (e: React.PointerEvent) => {
    if (disabled || e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    haptic('tap');
    setHolding(true);
    const t0 = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / HOLD_MS);
      setProgress(p);
      if (p < 1) {
        frame.current = requestAnimationFrame(step);
        return;
      }
      done.current = true;
      haptic('success');
      stop();
      onConfirm();
      // يرجع الزر لحالته بعد لحظة حتى يرى المستخدم الامتلاء الكامل
      setTimeout(() => {
        done.current = false;
        setProgress(0);
      }, 400);
    };
    frame.current = requestAnimationFrame(step);
  };

  const fill = tone === 'danger' ? 'bg-status-blocked' : 'bg-primary';
  const base = tone === 'danger' ? 'bg-status-blocked/80' : 'bg-primary/80';

  return (
    <div className="flex w-full flex-col items-center gap-2">
      <button
        type="button"
        disabled={disabled}
        onPointerDown={begin}
        onPointerUp={stop}
        onPointerLeave={stop}
        onPointerCancel={stop}
        onContextMenu={(e) => e.preventDefault()}
        onClick={(e) => {
          // detail === 0: تفعيل من لوحة المفاتيح أو قارئ الشاشة، لا من إصبع
          if (e.detail === 0 && !disabled) setDialogOpen(true);
        }}
        className={cn(
          'relative isolate flex min-h-touch-primary w-full touch-none select-none items-center justify-center gap-3 overflow-hidden rounded-xl px-6 text-card-title font-semibold text-on-primary shadow-sm transition-transform duration-fast',
          disabled
            ? 'cursor-not-allowed bg-bg text-text-secondary shadow-none ring-1 ring-inset ring-border-strong'
            : base,
          holding && 'scale-[0.98]',
        )}
      >
        {!disabled && (
          <span
            aria-hidden
            className={cn('absolute inset-0 -z-10 ltr:origin-left rtl:origin-right', fill)}
            style={{
              transform: `scaleX(${progress})`,
              transition: holding ? 'none' : 'transform 120ms',
            }}
          />
        )}
        {Icon && <Icon aria-hidden size={28} strokeWidth={2.25} />}
        <span>{label}</span>
      </button>
      {(disabled ? disabledReason : hint) && (
        <p className="text-center text-caption text-text-secondary">
          {disabled ? disabledReason : hint}
        </p>
      )}

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title={confirm.title}
        description={confirm.body}
        closeLabel={confirm.closeLabel}
        footer={
          <>
            <Button
              variant={tone === 'danger' ? 'danger' : 'primary'}
              size="field"
              fullWidth
              onClick={() => {
                setDialogOpen(false);
                haptic('success');
                onConfirm();
              }}
            >
              {confirm.confirmLabel}
            </Button>
            <Button variant="ghost" size="field" fullWidth onClick={() => setDialogOpen(false)}>
              {confirm.cancelLabel}
            </Button>
          </>
        }
      />
    </div>
  );
}
