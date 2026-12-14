'use client';

import type { Locale } from '@tick/i18n';
import type { Tables } from '@tick/db-types';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  PackageMinus,
  Plus,
  RotateCw,
  TriangleAlert,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { PageHeader } from '@/components/console/console-shell';
import { DataTable } from '@/components/console/data-table';
import { InventorySetup } from '@/components/console/inventory/inventory-setup';
import { ItemPanel } from '@/components/console/inventory/item-panel';
import {
  DamageDialog,
  IssueDialog,
  NewItemDialog,
} from '@/components/console/inventory/stock-dialogs';
import { useTerm } from '@/components/console/use-term';
import { CATEGORY_ICON } from '@/components/field/task-bits';
import { useSession } from '@/components/session-provider';
import { StockBadges } from '@/components/stock';
import { Button } from '@/components/ui/button';
import { ChipGroup } from '@/components/ui/forms';
import { InlineAlert, Skeleton, Thumb } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { useFmt, useNow } from '@/lib/format';
import {
  assetUrl,
  categoryIcon,
  riyadhDay,
  stateOf,
  useInventory,
  useUnitLabel,
} from '@/lib/inventory';
import { useDb } from '@/lib/use-db';

type Filter = 'all' | 'low' | 'nearExpiry' | 'expired';
type Tab = 'items' | 'setup';

export default function InventoryPage() {
  return (
    <Suspense>
      <InventoryScreen />
    </Suspense>
  );
}

/** المخزون (البرومبت §10.8.5): جدول بالشارات، الدفعات، دفتر الحركات، الاستلام والصرف والتالف والتعديل. بيانات حقيقية. */
function InventoryScreen() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const term = useTerm();
  const now = useNow();
  const fmt = useFmt();
  const params = useSearchParams();
  const { session } = useSession();
  const inv = useInventory();
  const unitLabel = useUnitLabel(inv.units.data);
  const sites = useDb<Tables<'sites'>[]>(inv.companyId && `sites:${inv.companyId}`, (db) =>
    db.from('sites').select('*').eq('company_id', inv.companyId!).order('created_at'),
  );
  const [tab, setTab] = useState<Tab>('items');
  const [filter, setFilter] = useState<Filter[]>([(params.get('f') as Filter) ?? 'all']);
  const [openId, setOpenId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'issue' | 'damage' | 'new' | null>(null);
  const today = riyadhDay(now);

  if (inv.error) {
    return (
      <InlineAlert
        tone="danger"
        icon={TriangleAlert}
        title={t('inventory.loadError')}
        action={
          <Button size="console" variant="secondary" icon={RotateCw} onClick={inv.reload}>
            {t('common.retry')}
          </Button>
        }
      />
    );
  }
  if (inv.loading || !session?.company) return <Skeleton className="h-96 rounded-lg" />;

  const items = inv.items.data!;
  const units = inv.units.data!;
  const warehouses = inv.warehouses.data!.filter((w) => w.active);
  const can = inv.can!;
  const rows = items.map((item) => ({ item, state: stateOf(item, today) }));
  const visible = rows.filter(
    (r) => filter[0] === 'all' || r.state.badges.includes(filter[0] as 'low'),
  );
  const open = items.find((i) => i.id === openId) ?? null;
  const closeDialog = (changed: boolean) => {
    setDialog(null);
    if (changed) inv.reload();
  };

  return (
    <>
      <PageHeader
        title={term('warehouse')}
        description={t('console.inventory.description')}
        actions={
          <>
            {can.manage && (
              <Link
                href="/m/inventory/receive"
                className="inline-flex min-h-touch-console items-center gap-2 rounded-lg bg-primary px-4 text-label font-semibold text-on-primary"
              >
                <ArrowDownToLine aria-hidden size={20} />
                {t('inventory.receive')}
              </Link>
            )}
            {can.issue && (
              <>
                <Button
                  size="console"
                  variant="secondary"
                  icon={ArrowUpFromLine}
                  onClick={() => setDialog('issue')}
                  disabled={!items.length || !warehouses.length}
                >
                  {t('requests.issue')}
                </Button>
                <Button
                  size="console"
                  variant="secondary"
                  icon={PackageMinus}
                  onClick={() => setDialog('damage')}
                  disabled={!items.length}
                >
                  {t('glossary.damaged')}
                </Button>
              </>
            )}
            {can.manage && (
              <Button
                size="console"
                variant="tertiary"
                icon={Plus}
                onClick={() => setDialog('new')}
              >
                {t('console.inventory.newItem')}
              </Button>
            )}
          </>
        }
      />

      <div role="tablist" className="flex gap-1 border-b border-border">
        {(['items', 'setup'] as Tab[]).map((k) => (
          <button
            key={k}
            role="tab"
            type="button"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={cn(
              'min-h-touch-console border-b-2 px-4 text-label font-semibold',
              tab === k ? 'border-primary text-primary' : 'border-transparent text-text-secondary',
            )}
          >
            {t(`console.inventory.tabs.${k}`)}
          </button>
        ))}
      </div>

      {tab === 'setup' ? (
        <InventorySetup
          companyId={session.company.id}
          sites={sites.data ?? []}
          warehouses={inv.warehouses.data!}
          categories={inv.categories.data!}
          units={units}
          canManage={can.manage}
          onChanged={inv.reload}
        />
      ) : (
        <DataTable
          rows={visible}
          getId={(r) => r.item.id}
          storageKey="inventory"
          exportName="inventory"
          activeId={openId ?? undefined}
          onOpen={(r) => setOpenId(r.item.id)}
          empty={t('console.inventory.empty')}
          toolbar={
            <ChipGroup
              label={t('team.filter')}
              value={filter}
              onChange={(v) => setFilter(v as Filter[])}
              options={(['all', 'low', 'nearExpiry', 'expired'] as Filter[]).map((f) => ({
                value: f,
                label: f === 'all' ? t('team.filters.all') : t(`inventory.badges.${f}`),
                count:
                  f === 'all' ? rows.length : rows.filter((r) => r.state.badges.includes(f)).length,
              }))}
            />
          }
          columns={[
            {
              id: 'item',
              header: t('console.inventory.item'),
              sort: (r) => lt(r.item.name as LocalizedText, locale),
              csv: (r) => lt(r.item.name as LocalizedText, locale),
              cell: (r) => (
                <span className={cn('flex items-center gap-3', !r.item.active && 'opacity-60')}>
                  <Thumb
                    icon={CATEGORY_ICON[categoryIcon(inv.categories.data, r.item.category_id)]}
                    src={assetUrl(r.item.image_path)}
                    size={36}
                  />
                  <span className="flex flex-col">
                    <span className="font-semibold">
                      {lt(r.item.name as LocalizedText, locale)}
                    </span>
                    {r.item.sku && (
                      <span className="text-caption text-text-secondary" dir="ltr">
                        {r.item.sku}
                      </span>
                    )}
                  </span>
                </span>
              ),
            },
            {
              id: 'status',
              header: t('console.tasks.status'),
              csv: (r) => r.state.badges.map((b) => t(`inventory.badges.${b}`)).join(' / '),
              cell: (r) => <StockBadges badges={r.state.badges} />,
            },
            {
              id: 'qty',
              header: t('console.inventory.onHand'),
              align: 'end',
              numeric: true,
              sort: (r) => r.state.onHand,
              csv: (r) => r.state.onHand,
              cell: (r) => `${fmt.number(r.state.onHand)} ${unitLabel(r.item.unit_id)}`,
            },
            {
              id: 'min',
              header: t('console.inventory.min'),
              align: 'end',
              numeric: true,
              sort: (r) => Number(r.item.min_qty),
              csv: (r) => Number(r.item.min_qty),
              cell: (r) => `${fmt.number(Number(r.item.min_qty))} ${unitLabel(r.item.unit_id)}`,
            },
            {
              id: 'batches',
              header: t('console.inventory.batches'),
              align: 'end',
              numeric: true,
              sort: (r) => r.item.batches.filter((b) => Number(b.qty_on_hand) > 0).length,
              cell: (r) => r.item.batches.filter((b) => Number(b.qty_on_hand) > 0).length,
            },
            {
              id: 'expiry',
              header: t('console.inventory.nextExpiry'),
              sort: (r) => r.state.nextExpiry ?? '9999',
              csv: (r) => r.state.nextExpiry ?? '',
              cell: (r) => (r.state.nextExpiry ? fmt.date(`${r.state.nextExpiry}T12:00:00Z`) : '—'),
            },
          ]}
        />
      )}

      <ItemPanel
        item={open}
        units={units}
        categories={inv.categories.data!}
        warehouses={inv.warehouses.data!}
        today={today}
        canManage={can.manage}
        onClose={() => setOpenId(null)}
        onChanged={inv.reload}
      />

      {dialog === 'issue' && (
        <IssueDialog
          items={items.filter((i) => i.active)}
          units={units}
          warehouses={warehouses}
          today={today}
          initialItem={openId ?? undefined}
          onClose={closeDialog}
        />
      )}
      {dialog === 'damage' && (
        <DamageDialog
          items={items}
          units={units}
          warehouses={inv.warehouses.data!}
          today={today}
          onClose={closeDialog}
        />
      )}
      {dialog === 'new' && (
        <NewItemDialog
          companyId={session.company.id}
          units={units}
          categories={inv.categories.data!}
          onClose={(id) => {
            setDialog(null);
            if (id) {
              inv.reload();
              setOpenId(id);
            }
          }}
        />
      )}
    </>
  );
}
