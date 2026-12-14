'use client';

import type { Locale } from '@tick/i18n';
import { fefoPlan, isExpired, toStockQty } from '@tick/domain';
import { ArrowUpFromLine, CircleAlert, PackageMinus, Plus } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { ChipGroup, Field, QuantityStepper, TextArea, TextInput } from '@/components/ui/forms';
import { lt, type LocalizedText } from '@/demo/types';
import { useFmt } from '@/lib/format';
import {
  inventoryError,
  operationKey,
  unitDef,
  useUnitLabel,
  type Category,
  type InventoryError,
  type ItemRow,
  type Unit,
  type Warehouse,
} from '@/lib/inventory';
import { supabaseBrowser } from '@/lib/supabase/client';

const selectClass =
  'min-h-touch-console w-full rounded-lg border border-border-input bg-surface px-3';

function ErrorLine({ error }: { error: InventoryError | null }) {
  const t = useTranslations('inventory.errors');
  if (!error) return null;
  return (
    <p
      role="alert"
      className="inline-flex items-center gap-2 text-label font-semibold text-status-blocked"
    >
      <CircleAlert aria-hidden size={18} />
      {t(error)}
    </p>
  );
}

/** الوحدات التي يمكن أن يُدخل بها هذا الصنف */
function unitChoices(item: ItemRow | undefined, units: Unit[]) {
  const stock = units.find((u) => u.id === item?.unit_id);
  if (!item || !stock) return [];
  const factors = Object.fromEntries(item.item_units.map((f) => [f.unit_id, Number(f.factor)]));
  return units.filter((u) => toStockQty(1, unitDef(u), unitDef(stock), factors) !== null);
}

function toStock(item: ItemRow | undefined, units: Unit[], unitId: string, qty: number) {
  const stock = units.find((u) => u.id === item?.unit_id);
  const unit = units.find((u) => u.id === unitId);
  if (!item || !stock || !unit) return null;
  const factors = Object.fromEntries(item.item_units.map((f) => [f.unit_id, Number(f.factor)]));
  return toStockQty(qty, unitDef(unit), unitDef(stock), factors);
}

/** الصرف (البرومبت §10.8.5): اختيار الصنف والمستودع والكمية، ومعاينة الدفعات بالأقرب انتهاءً قبل التنفيذ. */
export function IssueDialog({
  items,
  units,
  warehouses,
  today,
  initialItem,
  onClose,
}: {
  items: ItemRow[];
  units: Unit[];
  warehouses: Warehouse[];
  today: string;
  initialItem?: string;
  onClose: (changed: boolean) => void;
}) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const unitLabel = useUnitLabel(units);
  const [itemId, setItemId] = useState(initialItem ?? items[0]?.id ?? '');
  const item = items.find((i) => i.id === itemId);
  const [warehouseId, setWarehouseId] = useState(warehouses[0]?.id ?? '');
  const [unitId, setUnitId] = useState(item?.unit_id ?? '');
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState('');
  const [key] = useState(operationKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<InventoryError | null>(null);

  const need = toStock(item, units, unitId, qty);
  const batches = (item?.batches ?? [])
    .filter((b) => b.warehouse_id === warehouseId)
    .map((b) => ({
      id: b.id,
      qty: Number(b.qty_on_hand),
      expiresOn: b.expires_on,
      receivedAt: b.received_at,
      location: b.location,
    }));
  const plan = need !== null ? fefoPlan(batches, need, today) : null;

  return (
    <Dialog
      open
      onClose={() => onClose(false)}
      title={t('requests.issue')}
      description={t('console.inventory.issueBody')}
      closeLabel={t('common.close')}
      footer={
        <div className="flex w-full flex-col gap-2">
          <ErrorLine error={error} />
          <Button
            size="console"
            fullWidth
            icon={ArrowUpFromLine}
            loading={busy}
            disabled={!item || !plan || plan.short > 0 || qty <= 0}
            onClick={async () => {
              setBusy(true);
              setError(null);
              const { error: e } = await supabaseBrowser().rpc('inv_issue', {
                p_item: itemId,
                p_warehouse: warehouseId,
                p_qty: qty,
                p_unit: unitId,
                p_note: note || undefined,
                p_key: key,
              });
              setBusy(false);
              if (e) return setError(inventoryError(e));
              onClose(true);
            }}
          >
            {t('console.inventory.issueConfirm')}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <Field htmlFor="iss-item" label={t('console.inventory.item')}>
          <select
            id="iss-item"
            value={itemId}
            onChange={(e) => {
              setItemId(e.target.value);
              setUnitId(items.find((i) => i.id === e.target.value)?.unit_id ?? '');
            }}
            className={selectClass}
          >
            {items.map((i) => (
              <option key={i.id} value={i.id}>
                {lt(i.name as LocalizedText, locale)}
              </option>
            ))}
          </select>
        </Field>
        <Field htmlFor="iss-wh" label={t('receive.warehouseLabel')}>
          <select
            id="iss-wh"
            value={warehouseId}
            onChange={(e) => setWarehouseId(e.target.value)}
            className={selectClass}
          >
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {lt(w.name as LocalizedText, locale)}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-[1fr_auto] items-end gap-2">
          <QuantityStepper
            value={qty}
            onChange={setQty}
            unit={unitLabel(unitId)}
            label={t('receive.steps.qty')}
            decreaseLabel={t('receive.decrease')}
            increaseLabel={t('receive.increase')}
          />
          <Field htmlFor="iss-unit" label={t('receive.steps.unit')}>
            <select
              id="iss-unit"
              value={unitId}
              onChange={(e) => setUnitId(e.target.value)}
              className={selectClass}
            >
              {unitChoices(item, units).map((u) => (
                <option key={u.id} value={u.id}>
                  {unitLabel(u.id)}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {plan && item && (
          <section aria-labelledby="fefo-plan" className="flex flex-col gap-2 rounded-lg bg-bg p-3">
            <h3 id="fefo-plan" className="text-label font-bold">
              {t('console.inventory.fefoPlan')}
            </h3>
            {plan.allocations.map((a) => {
              const b = batches.find((x) => x.id === a.batchId)!;
              return (
                <p key={a.batchId} className="flex justify-between gap-2 text-label">
                  <span>
                    {b.location ?? '—'} ·{' '}
                    {b.expiresOn
                      ? t('requests.expires', { date: fmt.date(`${b.expiresOn}T12:00:00Z`) })
                      : t('requests.noExpiry')}
                  </span>
                  <span className="font-bold tabular-nums">
                    {fmt.number(a.qty)} {unitLabel(item.unit_id)}
                  </span>
                </p>
              );
            })}
            {plan.short > 0 && (
              <p
                role="alert"
                className="inline-flex items-center gap-2 text-label font-semibold text-status-blocked"
              >
                <CircleAlert aria-hidden size={18} />
                {t('console.inventory.shortBy', {
                  qty: fmt.number(plan.short),
                  unit: unitLabel(item.unit_id),
                })}
              </p>
            )}
          </section>
        )}
        <Field htmlFor="iss-note" label={t('console.inventory.note')}>
          <TextArea
            id="iss-note"
            rows={2}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
      </div>
    </Dialog>
  );
}

const DAMAGE_REASONS = ['expired', 'spoiled', 'dropped', 'other'] as const;

/** التالف: من دفعة محددة، بسبب إلزامي. المنتهي يظهر أولاً لأنه أكثر ما يُتلف. */
export function DamageDialog({
  items,
  units,
  warehouses,
  today,
  onClose,
}: {
  items: ItemRow[];
  units: Unit[];
  warehouses: Warehouse[];
  today: string;
  onClose: (changed: boolean) => void;
}) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const unitLabel = useUnitLabel(units);
  const withStock = items.filter((i) => i.batches.some((b) => Number(b.qty_on_hand) > 0));
  const [itemId, setItemId] = useState(withStock[0]?.id ?? '');
  const item = withStock.find((i) => i.id === itemId);
  const batches = (item?.batches ?? [])
    .filter((b) => Number(b.qty_on_hand) > 0)
    .sort((a, b) => (a.expires_on ?? '9999').localeCompare(b.expires_on ?? '9999'));
  const [batchId, setBatchId] = useState(batches[0]?.id ?? '');
  const batch = batches.find((b) => b.id === batchId) ?? batches[0];
  const [qty, setQty] = useState(1);
  const [reason, setReason] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [key] = useState(operationKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<InventoryError | null>(null);
  const wh = (id: string) =>
    lt(
      (warehouses.find((w) => w.id === id)?.name ?? { ar: '—', en: '—' }) as LocalizedText,
      locale,
    );

  return (
    <Dialog
      open
      onClose={() => onClose(false)}
      title={t('console.inventory.damagedTitle')}
      description={t('console.inventory.damagedBody')}
      closeLabel={t('common.close')}
      footer={
        <div className="flex w-full flex-col gap-2">
          <ErrorLine error={error} />
          <Button
            size="console"
            variant="danger"
            fullWidth
            icon={PackageMinus}
            loading={busy}
            disabled={!batch || !reason.length || qty <= 0 || qty > Number(batch.qty_on_hand)}
            onClick={async () => {
              setBusy(true);
              setError(null);
              const { error: e } = await supabaseBrowser().rpc('inv_damage', {
                p_batch: batch!.id,
                p_qty: qty,
                p_reason: reason[0]!,
                p_note: note || undefined,
                p_key: key,
              });
              setBusy(false);
              if (e) return setError(inventoryError(e));
              onClose(true);
            }}
          >
            {t('console.inventory.damagedConfirm')}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <Field htmlFor="dmg-item" label={t('console.inventory.item')}>
          <select
            id="dmg-item"
            value={itemId}
            onChange={(e) => {
              setItemId(e.target.value);
              setBatchId('');
            }}
            className={selectClass}
          >
            {withStock.map((i) => (
              <option key={i.id} value={i.id}>
                {lt(i.name as LocalizedText, locale)}
              </option>
            ))}
          </select>
        </Field>
        <Field htmlFor="dmg-batch" label={t('console.inventory.batch')}>
          <select
            id="dmg-batch"
            value={batch?.id ?? ''}
            onChange={(e) => setBatchId(e.target.value)}
            className={selectClass}
          >
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {wh(b.warehouse_id)} · {b.location ?? '—'} ·{' '}
                {b.expires_on
                  ? isExpired({ expiresOn: b.expires_on }, today)
                    ? t('console.inventory.expiredOn', {
                        date: fmt.date(`${b.expires_on}T12:00:00Z`),
                      })
                    : t('requests.expires', { date: fmt.date(`${b.expires_on}T12:00:00Z`) })
                  : t('requests.noExpiry')}{' '}
                · {fmt.number(Number(b.qty_on_hand))} {unitLabel(item?.unit_id)}
              </option>
            ))}
          </select>
        </Field>
        <QuantityStepper
          value={qty}
          onChange={setQty}
          unit={unitLabel(item?.unit_id)}
          label={t('receive.steps.qty')}
          decreaseLabel={t('receive.decrease')}
          increaseLabel={t('receive.increase')}
        />
        <ChipGroup
          label={t('override.reason')}
          value={reason}
          onChange={setReason}
          options={DAMAGE_REASONS.map((r) => ({
            value: r,
            label: t(`console.inventory.damageReasons.${r}`),
          }))}
        />
        <Field htmlFor="dmg-note" label={t('console.inventory.note')}>
          <TextArea
            id="dmg-note"
            rows={2}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
      </div>
    </Dialog>
  );
}

/** صنف جديد: الاسم بلغتين، التصنيف، وحدة الرصيد، والحد الأدنى. البقية من لوح الصنف. */
export function NewItemDialog({
  companyId,
  units,
  categories,
  onClose,
}: {
  companyId: string;
  units: Unit[];
  categories: Category[];
  onClose: (createdId: string | null) => void;
}) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const unitLabel = useUnitLabel(units);
  const [ar, setAr] = useState('');
  const [en, setEn] = useState('');
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? '');
  const [unitId, setUnitId] = useState(
    units.find((u) => u.code === 'kg')?.id ?? units[0]?.id ?? '',
  );
  const [min, setMin] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  return (
    <Dialog
      open
      onClose={() => onClose(null)}
      title={t('console.inventory.newItem')}
      closeLabel={t('common.close')}
      footer={
        <div className="flex w-full flex-col gap-2">
          {failed && <ErrorLine error="failed" />}
          <Button
            size="console"
            fullWidth
            icon={Plus}
            loading={busy}
            disabled={ar.trim().length < 2 || !unitId}
            onClick={async () => {
              setBusy(true);
              const { data, error } = await supabaseBrowser()
                .from('items')
                .insert({
                  company_id: companyId,
                  name: { ar: ar.trim(), en: en.trim() || ar.trim() },
                  category_id: categoryId || null,
                  unit_id: unitId,
                  min_qty: min,
                })
                .select('id')
                .single();
              setBusy(false);
              if (error || !data) return setFailed(true);
              onClose(data.id);
            }}
          >
            {t('console.inventory.newItem')}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <Field htmlFor="ni-ar" label={t('console.company.nameAr')}>
          <TextInput id="ni-ar" dir="rtl" value={ar} onChange={(e) => setAr(e.target.value)} />
        </Field>
        <Field htmlFor="ni-en" label={t('console.company.nameEn')}>
          <TextInput id="ni-en" dir="ltr" value={en} onChange={(e) => setEn(e.target.value)} />
        </Field>
        <Field htmlFor="ni-cat" label={t('console.inventory.category')}>
          <select
            id="ni-cat"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className={selectClass}
          >
            <option value="">—</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {lt(c.name as LocalizedText, locale)}
              </option>
            ))}
          </select>
        </Field>
        <Field
          htmlFor="ni-unit"
          label={t('console.inventory.stockUnit')}
          hint={t('console.inventory.stockUnitHint')}
        >
          <select
            id="ni-unit"
            value={unitId}
            onChange={(e) => setUnitId(e.target.value)}
            className={selectClass}
          >
            {units.map((u) => (
              <option key={u.id} value={u.id}>
                {unitLabel(u.id)}
              </option>
            ))}
          </select>
        </Field>
        <QuantityStepper
          value={min}
          onChange={setMin}
          unit={unitLabel(unitId)}
          label={t('console.inventory.min')}
          decreaseLabel={t('receive.decrease')}
          increaseLabel={t('receive.increase')}
        />
      </div>
    </Dialog>
  );
}
