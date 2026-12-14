'use client';

import type { Locale } from '@tick/i18n';
import { toStockQty } from '@tick/domain';
import { ArrowLeft, CircleAlert, PackageCheck } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { FieldShell } from '@/components/field/field-shell';
import { CATEGORY_ICON } from '@/components/field/task-bits';
import { Button } from '@/components/ui/button';
import { Field, QuantityStepper, SearchInput, Switch, TextInput } from '@/components/ui/forms';
import { HoldButton } from '@/components/ui/hold-button';
import { Card, KeyValue, Skeleton, Thumb } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { useRouter } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { useFmt, useNow } from '@/lib/format';
import {
  assetUrl,
  categoryIcon,
  inventoryError,
  operationKey,
  riyadhDay,
  unitDef,
  useInventory,
  useUnitLabel,
  type InventoryError,
} from '@/lib/inventory';
import { supabaseBrowser } from '@/lib/supabase/client';

const STEPS = ['item', 'qty', 'unit', 'expiry', 'location', 'confirm'] as const;
type Step = (typeof STEPS)[number];

/** استلام بخطوات كبيرة بسيطة: الصنف ← الكمية ← الوحدة ← الانتهاء ← الموقع ← تأكيد. يُسجّل في الدفتر. */
export default function ReceivePage() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const now = useNow();
  const router = useRouter();
  const inv = useInventory();
  const unitLabel = useUnitLabel(inv.units.data);
  const [step, setStep] = useState<Step>('item');
  const [itemId, setItemId] = useState<string | null>(null);
  const [qty, setQty] = useState(10);
  const [unitId, setUnitId] = useState<string | null>(null);
  const [noExpiry, setNoExpiry] = useState(false);
  const [expiry, setExpiry] = useState('');
  const [warehouseId, setWarehouseId] = useState<string | null>(null);
  const [location, setLocation] = useState('');
  const [q, setQ] = useState('');
  // مفتاح واحد لهذه العملية: لو انقطع الاتصال وأعاد المستخدم المحاولة لا يتكرر الاستلام
  const [opKey, setOpKey] = useState(operationKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<InventoryError | null>(null);
  const expId = useId();
  const locId = useId();
  const today = riyadhDay(now);

  const items = (inv.items.data ?? []).filter((i) => i.active);
  const item = items.find((i) => i.id === itemId);
  const units = inv.units.data ?? [];
  const stockUnit = units.find((u) => u.id === item?.unit_id);
  const unit = units.find((u) => u.id === (unitId ?? item?.unit_id));
  const factors = Object.fromEntries(
    (item?.item_units ?? []).map((f) => [f.unit_id, Number(f.factor)]),
  );
  // الوحدات الممكنة لهذا الصنف فقط (لا نعرض وحدة لا تتحول)
  const unitChoices = stockUnit
    ? units.filter((u) => toStockQty(1, unitDef(u), unitDef(stockUnit), factors) !== null)
    : [];
  const stockQty =
    unit && stockUnit ? toStockQty(qty, unitDef(unit), unitDef(stockUnit), factors) : null;
  const warehouses = (inv.warehouses.data ?? []).filter((w) => w.active);
  const warehouse = warehouses.find((w) => w.id === (warehouseId ?? warehouses[0]?.id));
  const recentLocations = [
    ...new Set(
      (item?.batches ?? [])
        .filter((b) => b.warehouse_id === warehouse?.id && b.location)
        .map((b) => b.location!),
    ),
  ].slice(0, 6);
  const expiredDate = !noExpiry && !!expiry && expiry < today;

  const idx = STEPS.indexOf(step);
  const next = () => setStep(STEPS[Math.min(idx + 1, STEPS.length - 1)]!);
  const canNext =
    (step === 'item' && !!item) ||
    (step === 'qty' && qty > 0) ||
    (step === 'unit' && stockQty !== null) ||
    (step === 'expiry' && (noExpiry || (!!expiry && !expiredDate))) ||
    (step === 'location' && !!warehouse && location.trim().length > 0);

  const submit = async () => {
    if (!item || !warehouse || !unit) return;
    setBusy(true);
    setError(null);
    const { error: e } = await supabaseBrowser().rpc('inv_receive', {
      p_item: item.id,
      p_warehouse: warehouse.id,
      p_qty: qty,
      p_unit: unit.id,
      p_expires_on: noExpiry ? undefined : expiry,
      p_location: location.trim(),
      p_key: opKey,
    });
    setBusy(false);
    if (e) return setError(inventoryError(e));
    setOpKey(operationKey());
    router.push('/m/inventory');
  };

  if (inv.loading) {
    return (
      <FieldShell live title={t('receive.title')} back="/m/inventory" hideNav>
        <Skeleton className="h-64 rounded-xl" />
      </FieldShell>
    );
  }

  return (
    <FieldShell
      live
      title={t('receive.title')}
      back={idx === 0 ? '/m/inventory' : undefined}
      hideNav
      trailing={
        <span className="pe-3 text-label font-semibold tabular-nums text-text-secondary">
          {t('run.stepOf', { current: idx + 1, total: STEPS.length })}
        </span>
      }
      actionBar={
        step === 'confirm' ? (
          <div className="flex flex-col gap-2">
            {error && (
              <p
                role="alert"
                className="inline-flex items-center gap-2 text-label font-semibold text-status-blocked"
              >
                <CircleAlert aria-hidden size={18} />
                {t(`inventory.errors.${error}`)}
              </p>
            )}
            <HoldButton
              label={busy ? t('receive.saving') : t('receive.hold')}
              icon={PackageCheck}
              disabled={busy}
              onConfirm={submit}
              confirm={{
                title: t('receive.review'),
                confirmLabel: t('receive.confirm'),
                cancelLabel: t('common.cancel'),
                closeLabel: t('common.close'),
              }}
            />
          </div>
        ) : (
          <div className="flex gap-2">
            {idx > 0 && (
              <Button size="field" variant="secondary" onClick={() => setStep(STEPS[idx - 1]!)}>
                {t('common.back')}
              </Button>
            )}
            <Button
              size="field"
              fullWidth
              iconEnd={ArrowLeft}
              flipIconEnd
              disabled={!canNext}
              onClick={next}
              className="flex-1"
            >
              {t('common.next')}
            </Button>
          </div>
        )
      }
    >
      <ol aria-hidden className="flex gap-1.5">
        {STEPS.map((s, i) => (
          <li
            key={s}
            className={cn('h-2 flex-1 rounded-full', i <= idx ? 'bg-primary' : 'bg-border')}
          />
        ))}
      </ol>

      <h2 className="text-h1 font-bold">{t(`receive.steps.${step}`)}</h2>

      {step === 'item' && (
        <div className="flex flex-col gap-3">
          <SearchInput
            label={t('inventory.search')}
            placeholder={t('inventory.search')}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <ul className="grid grid-cols-2 gap-2">
            {items
              .filter(
                (i) =>
                  !q.trim() ||
                  Object.values(i.name as Record<string, string>).some((n) =>
                    n.toLowerCase().includes(q.trim().toLowerCase()),
                  ),
              )
              .slice(0, 24)
              .map((i) => (
                <li key={i.id}>
                  <button
                    type="button"
                    aria-pressed={itemId === i.id}
                    onClick={() => {
                      setItemId(i.id);
                      setUnitId(i.unit_id);
                    }}
                    className={cn(
                      'flex min-h-24 w-full flex-col items-center justify-center gap-2 rounded-xl border-2 p-3 text-center',
                      itemId === i.id
                        ? 'border-primary bg-primary-subtle'
                        : 'border-border bg-surface',
                    )}
                  >
                    <Thumb
                      icon={CATEGORY_ICON[categoryIcon(inv.categories.data, i.category_id)]}
                      src={assetUrl(i.image_path)}
                      size={40}
                    />
                    <span className="text-label font-semibold">
                      {lt(i.name as LocalizedText, locale)}
                    </span>
                  </button>
                </li>
              ))}
          </ul>
        </div>
      )}

      {step === 'qty' && item && (
        <QuantityStepper
          value={qty}
          onChange={setQty}
          unit={unitLabel(unit?.id)}
          label={lt(item.name as LocalizedText, locale)}
          decreaseLabel={t('receive.decrease')}
          increaseLabel={t('receive.increase')}
          step={
            unit?.dimension === 'count' || unit?.dimension === 'pack'
              ? 1
              : unit?.to_base === 1
                ? 100
                : 1
          }
          hint={
            unit && stockUnit && unit.id !== stockUnit.id && stockQty !== null
              ? t('receive.conversionTo', {
                  qty: fmt.number(stockQty),
                  unit: unitLabel(stockUnit.id),
                })
              : undefined
          }
        />
      )}

      {step === 'unit' && (
        <div
          role="radiogroup"
          aria-label={t('receive.steps.unit')}
          className="grid grid-cols-3 gap-2"
        >
          {unitChoices.map((u) => (
            <button
              key={u.id}
              type="button"
              role="radio"
              aria-checked={unit?.id === u.id}
              onClick={() => setUnitId(u.id)}
              className={cn(
                'min-h-touch-primary rounded-xl border-2 text-card-title font-bold',
                unit?.id === u.id
                  ? 'border-primary bg-primary-subtle text-primary'
                  : 'border-border bg-surface',
              )}
            >
              {unitLabel(u.id)}
            </button>
          ))}
        </div>
      )}

      {step === 'expiry' && (
        <div className="flex flex-col gap-4">
          <Field
            htmlFor={expId}
            label={t('receive.expiryLabel')}
            error={expiredDate ? t('receive.expiredDate') : undefined}
          >
            <TextInput
              id={expId}
              type="date"
              min={today}
              value={expiry}
              disabled={noExpiry}
              onChange={(e) => setExpiry(e.target.value)}
              className="text-body-lg"
            />
          </Field>
          <Switch checked={noExpiry} onChange={setNoExpiry} label={t('requests.noExpiry')} />
        </div>
      )}

      {step === 'location' && (
        <div className="flex flex-col gap-4">
          {warehouses.length > 1 && (
            <div
              role="radiogroup"
              aria-label={t('receive.warehouseLabel')}
              className="flex flex-col gap-2"
            >
              <span className="text-label font-semibold">{t('receive.warehouseLabel')}</span>
              {warehouses.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  role="radio"
                  aria-checked={warehouse?.id === w.id}
                  onClick={() => setWarehouseId(w.id)}
                  className={cn(
                    'min-h-touch-primary rounded-xl border-2 px-4 text-start text-body font-semibold',
                    warehouse?.id === w.id
                      ? 'border-primary bg-primary-subtle text-primary'
                      : 'border-border bg-surface',
                  )}
                >
                  {lt(w.name as LocalizedText, locale)}
                </button>
              ))}
            </div>
          )}
          <Field
            htmlFor={locId}
            label={t('receive.locationLabel')}
            hint={t('receive.locationHint')}
          >
            <TextInput
              id={locId}
              value={location}
              maxLength={60}
              onChange={(e) => setLocation(e.target.value)}
            />
          </Field>
          {recentLocations.length > 0 && (
            <div className="flex flex-wrap gap-2" aria-label={t('receive.recentLocations')}>
              {recentLocations.map((l) => (
                <Button key={l} size="console" variant="secondary" onClick={() => setLocation(l)}>
                  {l}
                </Button>
              ))}
            </div>
          )}
        </div>
      )}

      {step === 'confirm' && item && unit && (
        <Card className="flex flex-col gap-4 p-4">
          <div className="flex items-center gap-3">
            <Thumb
              icon={CATEGORY_ICON[categoryIcon(inv.categories.data, item.category_id)]}
              src={assetUrl(item.image_path)}
              size={56}
            />
            <span className="text-h2 font-bold">{lt(item.name as LocalizedText, locale)}</span>
          </div>
          <dl className="grid grid-cols-2 gap-4">
            <KeyValue
              label={t('receive.steps.qty')}
              value={`${fmt.number(qty)} ${unitLabel(unit.id)}${stockUnit && unit.id !== stockUnit.id && stockQty !== null ? ` (${fmt.number(stockQty)} ${unitLabel(stockUnit.id)})` : ''}`}
            />
            <KeyValue
              label={t('receive.expiryLabel')}
              value={noExpiry ? t('requests.noExpiry') : fmt.date(`${expiry}T12:00:00Z`)}
            />
            <KeyValue
              label={t('receive.warehouseLabel')}
              value={warehouse ? lt(warehouse.name as LocalizedText, locale) : '—'}
            />
            <KeyValue label={t('receive.locationLabel')} value={location} />
          </dl>
        </Card>
      )}
    </FieldShell>
  );
}
