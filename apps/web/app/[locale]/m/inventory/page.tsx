'use client';

import type { Locale } from '@tick/i18n';
import { PackagePlus, RotateCw, TriangleAlert } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { FieldShell } from '@/components/field/field-shell';
import { CATEGORY_ICON } from '@/components/field/task-bits';
import { StockBadges } from '@/components/stock';
import { Button } from '@/components/ui/button';
import { SearchInput } from '@/components/ui/forms';
import { Card, InlineAlert, Skeleton, StateMessage, Thumb } from '@/components/ui/primitives';
import { Illustration } from '@/components/illustrations';
import { lt, type LocalizedText } from '@/demo/types';
import { Link } from '@/i18n/navigation';
import {
  assetUrl,
  categoryIcon,
  riyadhDay,
  stateOf,
  useInventory,
  useUnitLabel,
} from '@/lib/inventory';
import { useFmt, useNow } from '@/lib/format';

/** المستودع — المخزون (البرومبت §10.7.12): بحث، شارات الحالة، واستلام بخطوات كبيرة. بيانات حقيقية. */
export default function InventoryPage() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const now = useNow();
  const fmt = useFmt();
  const inv = useInventory();
  const unitLabel = useUnitLabel(inv.units.data);
  const [q, setQ] = useState('');
  const today = riyadhDay(now);

  const needle = q.trim().toLowerCase();
  const rows = (inv.items.data ?? [])
    .filter((i) => i.active)
    .map((item) => ({ item, state: stateOf(item, today) }))
    .filter(
      ({ item }) =>
        !needle ||
        Object.values(item.name as Record<string, string>).some((n) =>
          n.toLowerCase().includes(needle),
        ) ||
        item.sku?.toLowerCase().includes(needle),
    )
    // الأحوج للانتباه أولاً: منتهي، ثم منخفض، ثم قريب الانتهاء
    .sort(
      (a, b) =>
        rank(b.state.badges) - rank(a.state.badges) ||
        lt(a.item.name as LocalizedText, locale).localeCompare(
          lt(b.item.name as LocalizedText, locale),
          locale,
        ),
    );

  return (
    <FieldShell
      live
      hero={
        <header className="flex flex-col gap-3 pt-2">
          <h1 className="text-h1 font-bold">{t('nav.inventory')}</h1>
          <SearchInput
            label={t('inventory.search')}
            placeholder={t('inventory.search')}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </header>
      }
      actionBar={
        inv.can?.manage && (
          <Link
            href="/m/inventory/receive"
            className="inline-flex min-h-touch-primary w-full items-center justify-center gap-3 rounded-xl bg-primary text-card-title font-semibold text-on-primary"
          >
            <PackagePlus aria-hidden size={26} />
            {t('inventory.receive')}
          </Link>
        )
      }
    >
      {inv.error ? (
        <InlineAlert
          tone="danger"
          icon={TriangleAlert}
          title={t('inventory.loadError')}
          action={
            <Button size="field" variant="secondary" icon={RotateCw} onClick={inv.reload}>
              {t('common.retry')}
            </Button>
          }
        />
      ) : inv.loading ? (
        <div className="flex flex-col gap-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 rounded-xl" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <StateMessage
          illustration={<Illustration name="empty-requests" />}
          title={q ? t('inventory.noMatch') : t('inventory.emptyTitle')}
          body={q ? undefined : t('inventory.emptyBody')}
        />
      ) : (
        <Card as="section" className="px-4" aria-label={t('nav.inventory')}>
          <ul className="divide-y divide-border">
            {rows.map(({ item, state }) => (
              <li key={item.id} className="flex items-center gap-3 py-3">
                <Thumb
                  icon={CATEGORY_ICON[categoryIcon(inv.categories.data, item.category_id)]}
                  src={assetUrl(item.image_path)}
                  size={48}
                />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="truncate text-body font-semibold">
                    {lt(item.name as LocalizedText, locale)}
                  </span>
                  {inv.can?.view && <StockBadges badges={state.badges} />}
                </div>
                {inv.can?.view && (
                  <span className="text-end">
                    <span className="block text-card-title font-bold tabular-nums">
                      {fmt.number(state.onHand)}
                    </span>
                    <span className="text-caption text-text-secondary">
                      {unitLabel(item.unit_id)}
                    </span>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </FieldShell>
  );
}

function rank(badges: readonly string[]): number {
  return (
    (badges.includes('expired') ? 4 : 0) +
    (badges.includes('low') ? 2 : 0) +
    (badges.includes('nearExpiry') ? 1 : 0)
  );
}
