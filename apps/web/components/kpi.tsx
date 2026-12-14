'use client';

import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';

export type KpiTone = 'neutral' | 'danger' | 'warning' | 'success';

/** بطاقة مؤشر: تفتح قائمة مفلترة (البرومبت §10.8.1). */
export function KpiCard({
  label,
  value,
  sub,
  icon: Icon,
  tone = 'neutral',
  href,
  flash,
}: {
  label: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
  icon: LucideIcon;
  tone?: KpiTone;
  href: string;
  flash?: boolean;
}) {
  const tones: Record<KpiTone, string> = {
    neutral: 'text-text-secondary',
    danger: 'text-status-blocked',
    warning: 'text-status-checking',
    success: 'text-status-ready',
  };
  return (
    <Link
      href={href}
      className={cn(
        'flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 shadow-sm transition-shadow duration-fast hover:shadow-md [[data-surface=console]_&]:rounded-lg',
        flash && 'tk-flash',
      )}
    >
      <span className={cn('inline-flex items-center gap-2 text-label font-semibold', tones[tone])}>
        <Icon aria-hidden size={20} />
        <span className="text-text-secondary">{label}</span>
      </span>
      <span
        className={cn(
          'text-display font-bold tabular-nums',
          tone === 'neutral' ? 'text-text' : tones[tone],
        )}
      >
        {value}
      </span>
      {sub && <span className="text-caption text-text-secondary">{sub}</span>}
    </Link>
  );
}
