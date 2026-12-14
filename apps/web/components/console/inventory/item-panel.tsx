'use client';

import type { Locale } from '@tick/i18n';
import type { Tables } from '@tick/db-types';
import { fefoOrder, isExpired } from '@tick/domain';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  ClipboardCheck,
  ImageUp,
  PackageMinus,
  Plus,
  Scale,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { CustomFieldsForm } from '@/components/console/custom-fields-form';
import { SidePanel } from '@/components/console/side-panel';
import { Button, IconButton } from '@/components/ui/button';
import { ChipGroup, Field, Switch, TextInput } from '@/components/ui/forms';
import { Skeleton } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { compressImage, extensionOf } from '@/lib/image';
import { cn } from '@/lib/cn';
import { useFmt } from '@/lib/format';
import {
  inventoryError,
  operationKey,
  useUnitLabel,
  type Batch,
  type Category,
  type InventoryError,
  type ItemRow,
  type Unit,
  type Warehouse,
} from '@/lib/inventory';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useDb } from '@/lib/use-db';

const KIND_ICON: Record<string, { icon: LucideIcon; className: string }> = {
  receive: { icon: ArrowDownToLine, className: 'text-status-ready' },
  issue: { icon: ArrowUpFromLine, className: 'text-status-in-progress' },
  consume: { icon: ArrowUpFromLine, className: 'text-status-in-progress' },
  damaged: { icon: PackageMinus, className: 'text-status-blocked' },
  adjust: { icon: Scale, className: 'text-text-secondary' },
};
const ADJUST_REASONS = ['count', 'found', 'lost', 'correction'] as const;
const selectClass = 'min-h-touch-console rounded-lg border border-border-input bg-surface px-3';

type Movement = Tables<'stock_movements'>;

export function ItemPanel({
  item,
  units,
  categories,
  warehouses,
  today,
  canManage,
  onClose,
  onChanged,
}: {
  item: ItemRow | null;
  units: Unit[];
  categories: Category[];
  warehouses: Warehouse[];
  today: string;
  canManage: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const unitLabel = useUnitLabel(units);

  return (
    <SidePanel
      open={item !== null}
      onClose={onClose}
      title={item ? lt(item.name as LocalizedText, locale) : ''}
      subtitle={
        item && (
          <span className="text-label text-text-secondary">
            {t('console.inventory.stockIn', { unit: unitLabel(item.unit_id) })}
          </span>
        )
      }
      tabs={
        item
          ? [
              {
                id: 'batches',
                label: t('console.inventory.batches'),
                content: (
                  <BatchesTab
                    key={item.id}
                    item={item}
                    units={units}
                    warehouses={warehouses}
                    today={today}
                    canManage={canManage}
                    onChanged={onChanged}
                  />
                ),
              },
              {
                id: 'ledger',
                label: t('console.inventory.ledger'),
                content: <LedgerTab key={item.id} item={item} units={units} />,
              },
              {
                id: 'settings',
                label: t('console.inventory.settings'),
                content: (
                  <SettingsTab
                    key={item.id}
                    item={item}
                    units={units}
                    categories={categories}
                    canManage={canManage}
                    onChanged={onChanged}
                  />
                ),
              },
            ]
          : undefined
      }
    />
  );
}

function BatchesTab({
  item,
  units,
  warehouses,
  today,
  canManage,
  onChanged,
}: {
  item: ItemRow;
  units: Unit[];
  warehouses: Warehouse[];
  today: string;
  canManage: boolean;
  onChanged: () => void;
}) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const unitLabel = useUnitLabel(units);
  const [counting, setCounting] = useState<string | null>(null);
  const live = item.batches.filter((b) => Number(b.qty_on_hand) > 0);
  // أول دفعة صالحة في كل مستودع هي التي سيُصرف منها (FEFO)
  const nextOut = new Set(
    warehouses.map(
      (w) =>
        fefoOrder(
          live
            .filter((b) => b.warehouse_id === w.id)
            .map((b) => ({
              id: b.id,
              qty: Number(b.qty_on_hand),
              expiresOn: b.expires_on,
              receivedAt: b.received_at,
            })),
          today,
        )[0]?.id,
    ),
  );
  const sorted = [...live].sort((a, b) =>
    (a.expires_on ?? '9999').localeCompare(b.expires_on ?? '9999'),
  );

  if (sorted.length === 0)
    return <p className="text-label text-text-secondary">{t('console.inventory.noBatches')}</p>;
  return (
    <ul className="flex flex-col gap-2">
      {sorted.map((b) => {
        const expired = isExpired({ expiresOn: b.expires_on }, today);
        return (
          <li
            key={b.id}
            className={cn(
              'flex flex-col gap-2 rounded-lg border p-3',
              expired ? 'border-status-blocked' : 'border-border',
            )}
          >
            <div className="flex items-center gap-3">
              <span className="flex flex-1 flex-col">
                <span className="text-label font-semibold">
                  {lt(
                    (warehouses.find((w) => w.id === b.warehouse_id)?.name ?? {
                      ar: '—',
                      en: '—',
                    }) as LocalizedText,
                    locale,
                  )}{' '}
                  · {b.location ?? '—'}
                </span>
                <span
                  className={cn(
                    'text-caption',
                    expired ? 'font-semibold text-status-blocked' : 'text-text-secondary',
                  )}
                >
                  {b.expires_on
                    ? expired
                      ? t('console.inventory.expiredOn', {
                          date: fmt.date(`${b.expires_on}T12:00:00Z`),
                        })
                      : t('requests.expires', { date: fmt.date(`${b.expires_on}T12:00:00Z`) })
                    : t('requests.noExpiry')}
                </span>
              </span>
              {nextOut.has(b.id) && (
                <span
                  className="rounded-full bg-primary px-2 py-0.5 text-caption font-bold text-on-primary"
                  title={t('console.inventory.fefoHint')}
                >
                  {t('console.inventory.nextOut')}
                </span>
              )}
              <span className="text-label font-bold tabular-nums">
                {fmt.number(Number(b.qty_on_hand))} {unitLabel(item.unit_id)}
              </span>
              {canManage && (
                <IconButton
                  size="compact"
                  icon={ClipboardCheck}
                  label={t('console.inventory.count')}
                  onClick={() => setCounting(counting === b.id ? null : b.id)}
                />
              )}
            </div>
            {counting === b.id && (
              <CountForm
                batch={b}
                unit={unitLabel(item.unit_id)}
                onDone={(changed) => {
                  setCounting(null);
                  if (changed) onChanged();
                }}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** العدّ الفعلي لدفعة: الفرق يُسجّل حركة تعديل بسبب. */
function CountForm({
  batch,
  unit,
  onDone,
}: {
  batch: Batch;
  unit: string;
  onDone: (changed: boolean) => void;
}) {
  const t = useTranslations();
  const [counted, setCounted] = useState(String(batch.qty_on_hand));
  const [reason, setReason] = useState<string[]>(['count']);
  const [key] = useState(operationKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<InventoryError | null>(null);
  const value = Number(counted);

  return (
    <form
      className="flex flex-col gap-3 border-t border-border pt-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const { error: err } = await supabaseBrowser().rpc('inv_adjust', {
          p_batch: batch.id,
          p_counted: value,
          p_reason: reason[0]!,
          p_key: key,
        });
        setBusy(false);
        if (err) return setError(inventoryError(err));
        onDone(true);
      }}
    >
      <Field htmlFor={`count-${batch.id}`} label={t('console.inventory.counted', { unit })}>
        <TextInput
          id={`count-${batch.id}`}
          type="number"
          min={0}
          step="any"
          value={counted}
          onChange={(e) => setCounted(e.target.value)}
          className="w-40"
        />
      </Field>
      <ChipGroup
        label={t('override.reason')}
        value={reason}
        onChange={(v) => setReason(v.length ? v : reason)}
        options={ADJUST_REASONS.map((r) => ({
          value: r,
          label: t(`console.inventory.adjustReasons.${r}`),
        }))}
      />
      {error && (
        <p role="alert" className="text-label font-semibold text-status-blocked">
          {t(`inventory.errors.${error}`)}
        </p>
      )}
      <Button
        type="submit"
        size="console"
        variant="secondary"
        className="self-start"
        icon={Check}
        loading={busy}
        disabled={counted === '' || value < 0 || value === Number(batch.qty_on_hand)}
      >
        {t('console.inventory.saveCount')}
      </Button>
    </form>
  );
}

function LedgerTab({ item, units }: { item: ItemRow; units: Unit[] }) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const unitLabel = useUnitLabel(units);
  const ledger = useDb<Movement[]>(
    `ledger:${item.id}:${item.batches.map((b) => b.qty_on_hand).join(',')}`,
    (db) =>
      db
        .from('stock_movements')
        .select('*')
        .eq('item_id', item.id)
        .order('id', { ascending: false })
        .limit(100),
  );
  const actorIds = [
    ...new Set((ledger.data ?? []).map((m) => m.actor_id).filter((x): x is string => Boolean(x))),
  ];
  const people = useDb<Pick<Tables<'profiles'>, 'id' | 'full_name'>[]>(
    ledger.data && `ledger-people:${actorIds.join(',')}`,
    (db) => db.from('profiles').select('id, full_name').in('id', actorIds),
  );
  const who = (id: string | null) => {
    const p = people.data?.find((x) => x.id === id);
    return p ? lt(p.full_name as LocalizedText, locale) : t('console.audit.system');
  };

  if (!ledger.data) return <Skeleton className="h-40 rounded-lg" />;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-caption text-text-secondary">{t('console.inventory.ledgerNote')}</p>
      {ledger.data.length === 0 && (
        <p className="text-label text-text-secondary">{t('console.inventory.noMovements')}</p>
      )}
      <ul className="divide-y divide-border">
        {ledger.data.map((m) => {
          const { icon: Icon, className } = KIND_ICON[m.kind] ?? KIND_ICON.adjust!;
          return (
            <li key={m.id} className="flex items-start gap-3 py-2">
              <Icon aria-hidden size={18} className={cn('mt-0.5 shrink-0', className)} />
              <span className="flex flex-1 flex-col">
                <span className="text-label font-semibold">
                  {t(`console.inventory.kinds.${m.kind as 'receive'}`)}
                  {m.reason && ` · ${t(`console.inventory.reasons.${m.reason as 'expired'}`)}`}
                </span>
                <span className="text-caption text-text-secondary">
                  {who(m.actor_id)} · {fmt.date(m.at)} {fmt.time(m.at)}
                  {m.note && ` · ${m.note}`}
                </span>
              </span>
              <span
                className={cn(
                  'text-label font-bold tabular-nums',
                  Number(m.qty) > 0 ? 'text-status-ready' : 'text-text',
                )}
              >
                <bdi dir="ltr">
                  {Number(m.qty) > 0 ? '+' : '−'}
                  {fmt.number(Math.abs(Number(m.qty)))}
                </bdi>{' '}
                {unitLabel(item.unit_id)}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function SettingsTab({
  item,
  units,
  categories,
  canManage,
  onChanged,
}: {
  item: ItemRow;
  units: Unit[];
  categories: Category[];
  canManage: boolean;
  onChanged: () => void;
}) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const unitLabel = useUnitLabel(units);
  const name = item.name as LocalizedText;
  const [draft, setDraft] = useState({
    ar: name.ar,
    en: name.en ?? '',
    sku: item.sku ?? '',
    category_id: item.category_id ?? '',
    min_qty: String(item.min_qty),
    expiry_alert_days: String(item.expiry_alert_days),
  });
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle');
  const [newUnit, setNewUnit] = useState('');
  const [newFactor, setNewFactor] = useState('');
  const [uploadFailed, setUploadFailed] = useState(false);
  const itemFields = useDb<Tables<'custom_field_defs'>[]>(`fields-item:${item.company_id}`, (db) =>
    db
      .from('custom_field_defs')
      .select('*')
      .eq('company_id', item.company_id)
      .eq('entity', 'item')
      .order('created_at'),
  );
  const db = supabaseBrowser();
  const set = (patch: Partial<typeof draft>) => {
    setDraft({ ...draft, ...patch });
    setState('idle');
  };
  const extraUnits = units.filter(
    (u) => u.id !== item.unit_id && !item.item_units.some((x) => x.unit_id === u.id),
  );

  return (
    <div className="flex flex-col gap-6">
      <form
        className="flex flex-col gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setState('saving');
          const { error } = await db
            .from('items')
            .update({
              name: { ...name, ar: draft.ar.trim(), en: draft.en.trim() || draft.ar.trim() },
              sku: draft.sku.trim() || null,
              category_id: draft.category_id || null,
              min_qty: Number(draft.min_qty),
              expiry_alert_days: Number(draft.expiry_alert_days),
            })
            .eq('id', item.id);
          setState(error ? 'failed' : 'saved');
          if (!error) onChanged();
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <Field htmlFor="it-ar" label={t('console.company.nameAr')}>
            <TextInput
              id="it-ar"
              dir="rtl"
              disabled={!canManage}
              value={draft.ar}
              onChange={(e) => set({ ar: e.target.value })}
            />
          </Field>
          <Field htmlFor="it-en" label={t('console.company.nameEn')}>
            <TextInput
              id="it-en"
              dir="ltr"
              disabled={!canManage}
              value={draft.en}
              onChange={(e) => set({ en: e.target.value })}
            />
          </Field>
          <Field htmlFor="it-cat" label={t('console.inventory.category')}>
            <select
              id="it-cat"
              disabled={!canManage}
              value={draft.category_id}
              onChange={(e) => set({ category_id: e.target.value })}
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
          <Field htmlFor="it-sku" label={t('console.inventory.sku')}>
            <TextInput
              id="it-sku"
              dir="ltr"
              disabled={!canManage}
              maxLength={40}
              value={draft.sku}
              onChange={(e) => set({ sku: e.target.value })}
            />
          </Field>
          <Field
            htmlFor="it-min"
            label={`${t('console.inventory.min')} (${unitLabel(item.unit_id)})`}
          >
            <TextInput
              id="it-min"
              type="number"
              min={0}
              step="any"
              disabled={!canManage}
              value={draft.min_qty}
              onChange={(e) => set({ min_qty: e.target.value })}
            />
          </Field>
          <Field
            htmlFor="it-days"
            label={t('console.inventory.alertDays')}
            hint={t('console.inventory.alertDaysHint')}
          >
            <TextInput
              id="it-days"
              type="number"
              min={0}
              max={365}
              disabled={!canManage}
              value={draft.expiry_alert_days}
              onChange={(e) => set({ expiry_alert_days: e.target.value })}
            />
          </Field>
        </div>
        {state === 'failed' && (
          <p role="alert" className="text-label font-semibold text-status-blocked">
            {t('inventory.errors.failed')}
          </p>
        )}
        {canManage && (
          <Button
            type="submit"
            size="console"
            className="self-start"
            icon={state === 'saved' ? Check : undefined}
            loading={state === 'saving'}
            disabled={draft.ar.trim().length < 2}
          >
            {state === 'saved' ? t('console.common.saved') : t('console.common.save')}
          </Button>
        )}
      </form>

      {canManage && (
        <section className="flex flex-col gap-2">
          <h3 className="text-label font-bold">{t('console.inventory.image')}</h3>
          <label className="inline-flex min-h-touch-console w-fit cursor-pointer items-center gap-2 rounded-lg border border-border-input bg-surface px-4 text-label font-semibold hover:bg-bg">
            <ImageUp aria-hidden size={20} />
            {t('console.inventory.uploadImage')}
            <input
              type="file"
              accept="image/png,image/webp,image/jpeg"
              className="sr-only"
              onChange={async (e) => {
                const picked = e.target.files?.[0];
                if (!picked) return;
                setUploadFailed(false);
                const file = await compressImage(picked, 'item');
                const ext =
                  file === picked
                    ? (picked.name.split('.').pop()?.toLowerCase() ?? 'jpg')
                    : extensionOf(file);
                const path = `${item.company_id}/items/${item.id}-${file.size}.${ext}`;
                const up = await db.storage
                  .from('company-assets')
                  .upload(path, file, { upsert: true, contentType: file.type });
                const saved = up.error
                  ? null
                  : await db.from('items').update({ image_path: path }).eq('id', item.id);
                e.target.value = '';
                if (!saved || saved.error) return setUploadFailed(true);
                onChanged();
              }}
            />
          </label>
          {uploadFailed && (
            <p role="alert" className="text-label font-semibold text-status-blocked">
              {t('console.company.uploadError')}
            </p>
          )}
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h3 className="text-label font-bold">{t('console.inventory.packUnits')}</h3>
        <p className="text-caption text-text-secondary">{t('console.inventory.packUnitsHint')}</p>
        <ul className="divide-y divide-border">
          {item.item_units.length === 0 && (
            <li className="py-2 text-label text-text-secondary">—</li>
          )}
          {item.item_units.map((f) => (
            <li key={f.unit_id} className="flex items-center gap-3 py-2 text-label">
              <span className="flex-1">
                1 {unitLabel(f.unit_id)} = {Number(f.factor)} {unitLabel(item.unit_id)}
              </span>
              {canManage && (
                <IconButton
                  size="compact"
                  icon={Trash2}
                  label={t('console.inventory.removePackUnit', { unit: unitLabel(f.unit_id) })}
                  onClick={async () => {
                    const { error } = await db
                      .from('item_units')
                      .delete()
                      .eq('item_id', item.id)
                      .eq('unit_id', f.unit_id);
                    if (!error) onChanged();
                  }}
                />
              )}
            </li>
          ))}
        </ul>
        {canManage && extraUnits.length > 0 && (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const { error } = await db.from('item_units').insert({
                company_id: item.company_id,
                item_id: item.id,
                unit_id: newUnit,
                factor: Number(newFactor),
              });
              if (!error) {
                setNewUnit('');
                setNewFactor('');
                onChanged();
              }
            }}
          >
            <Field htmlFor="pu-unit" label={t('console.inventory.packUnit')}>
              <select
                id="pu-unit"
                value={newUnit}
                onChange={(e) => setNewUnit(e.target.value)}
                className={selectClass}
              >
                <option value="">—</option>
                {extraUnits.map((u) => (
                  <option key={u.id} value={u.id}>
                    {unitLabel(u.id)}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              htmlFor="pu-factor"
              label={t('console.inventory.packFactor', { unit: unitLabel(item.unit_id) })}
            >
              <TextInput
                id="pu-factor"
                type="number"
                min={0}
                step="any"
                value={newFactor}
                onChange={(e) => setNewFactor(e.target.value)}
                className="w-28"
              />
            </Field>
            <Button
              type="submit"
              size="console"
              variant="tertiary"
              icon={Plus}
              disabled={!newUnit || !(Number(newFactor) > 0)}
            >
              {t('console.inventory.addPackUnit')}
            </Button>
          </form>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-label font-bold">{t('console.customFields.title')}</h3>
        <CustomFieldsForm
          id={`item-${item.id}`}
          defs={itemFields.data ?? []}
          values={(item.custom as Record<string, string | number | null>) ?? {}}
          readOnly={!canManage}
          onSave={async (custom) => {
            const { error } = await db.from('items').update({ custom }).eq('id', item.id);
            if (error) return false;
            onChanged();
            return true;
          }}
        />
      </section>

      {canManage && (
        <Switch
          checked={item.active}
          onChange={async (v) => {
            const { error } = await db.from('items').update({ active: v }).eq('id', item.id);
            if (!error) onChanged();
          }}
          label={t('console.inventory.activeItem')}
        />
      )}
    </div>
  );
}
