'use client';

import { firstDayItems, firstDayOpen, type FirstDay } from '@tick/domain';
import { ListChecks } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { useDb } from '@/lib/use-db';

/** بطاقة "أول يوم" أعلى شاشة المهام للموظف الجديد حتى يكمل قائمته أو يخفيها. */
export function FirstDayCard() {
  const t = useTranslations('firstDay');
  const day = useDb<FirstDay>('first-day', (db) => db.rpc('my_first_day') as never);
  if (!firstDayOpen(day.data)) return null;
  const items = firstDayItems(day.data!);
  return (
    <Link
      href="/m/first-day"
      className="flex items-center gap-3 rounded-xl border border-primary bg-primary-subtle p-4"
    >
      <ListChecks aria-hidden size={28} className="shrink-0 text-primary" />
      <span className="flex flex-1 flex-col">
        <span className="text-card-title font-semibold text-primary">{t('cardTitle')}</span>
        <span className="text-caption text-text-secondary">
          {t('progress', { done: items.filter((i) => i.done).length, total: items.length })}
        </span>
      </span>
    </Link>
  );
}
