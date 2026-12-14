'use client';

import type { StockBadge } from '@tick/domain';
import { CalendarClock, CircleCheck, CircleX, TrendingDown, type LucideIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/cn';

/** شارات المخزون (البرومبت §10.7.12): الحالة دائماً لون + أيقونة + نص (قاعدة 10). */
const STYLE: Record<StockBadge, { icon: LucideIcon; className: string }> = {
  inStock: { icon: CircleCheck, className: 'bg-badge-ready-bg text-badge-ready-fg' },
  low: { icon: TrendingDown, className: 'bg-badge-checking-bg text-badge-checking-fg' },
  nearExpiry: { icon: CalendarClock, className: 'bg-badge-checking-bg text-badge-checking-fg' },
  expired: { icon: CircleX, className: 'bg-badge-blocked-bg text-badge-blocked-fg' },
};

export function StockBadges({ badges }: { badges: readonly StockBadge[] }) {
  const t = useTranslations('inventory.badges');
  return (
    <span className="flex flex-wrap gap-1.5">
      {badges.map((b) => {
        const { icon: Icon, className } = STYLE[b];
        return (
          <span
            key={b}
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-caption font-semibold',
              className,
            )}
          >
            <Icon aria-hidden size={14} strokeWidth={2.25} />
            {t(b)}
          </span>
        );
      })}
    </span>
  );
}
