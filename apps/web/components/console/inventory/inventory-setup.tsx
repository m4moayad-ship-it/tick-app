'use client';

import type { Locale } from '@tick/i18n';
import type { Tables } from '@tick/db-types';
import { Plus } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { CATEGORY_ICON } from '@/components/field/task-bits';
import { Button } from '@/components/ui/button';
import { Field, Switch, TextInput } from '@/components/ui/forms';
import { Card, SectionTitle, Thumb } from '@/components/ui/primitives';
import { lt, type ItemCategory, type LocalizedText } from '@/demo/types';
import { useUnitLabel, type Category, type Unit, type Warehouse } from '@/lib/inventory';
import { supabaseBrowser } from '@/lib/supabase/client';

const selectClass = 'min-h-touch-console rounded-lg border border-border-input bg-surface px-3';
const ICONS = Object.keys(CATEGORY_ICON) as ItemCategory[];
const DIMENSIONS = ['mass', 'volume', 'count', 'pack'] as const;

/** إعداد المخزون: المستودعات والتصنيفات والوحدات (البرومبت §7). */
export function InventorySetup({
  companyId,
  sites,
  warehouses,
  categories,
  units,
  canManage,
  onChanged,
}: {
  companyId: string;
  sites: Tables<'sites'>[];
  warehouses: Warehouse[];
  categories: Category[];
  units: Unit[];
  canManage: boolean;
  onChanged: () => void;
}) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const unitLabel = useUnitLabel(units);
  const db = supabaseBrowser();
  const [wh, setWh] = useState({ ar: '', en: '', site: sites[0]?.id ?? '' });
  const [cat, setCat] = useState<{ ar: string; en: string; icon: ItemCategory }>({
    ar: '',
    en: '',
    icon: 'consumables',
  });
  const [unit, setUnit] = useState<{
    ar: string;
    en: string;
    dimension: (typeof DIMENSIONS)[number];
    toBase: string;
  }>({ ar: '', en: '', dimension: 'pack', toBase: '1' });
  const name = (x: unknown) => lt(x as LocalizedText, locale);

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card as="section" aria-labelledby="whs" className="flex flex-col gap-3 p-5">
        <SectionTitle id="whs">{t('console.inventory.warehouses')}</SectionTitle>
        <p className="text-label text-text-secondary">{t('console.inventory.warehousesHint')}</p>
        <ul className="divide-y divide-border">
          {warehouses.map((w) => (
            <li key={w.id} className="flex flex-col gap-2 py-3">
              <span className="flex items-center gap-2">
                <span className="flex-1 font-semibold">{name(w.name)}</span>
                <span className="text-caption text-text-secondary">
                  {name(sites.find((s) => s.id === w.site_id)?.name)}
                </span>
              </span>
              <Switch
                checked={w.feeds_readiness}
                disabled={!canManage}
                onChange={async (v) => {
                  const { error } = await db
                    .from('warehouses')
                    .update({ feeds_readiness: v })
                    .eq('id', w.id);
                  if (!error) onChanged();
                }}
                label={t('console.inventory.feedsReadiness')}
              />
              <Switch
                checked={w.active}
                disabled={!canManage}
                onChange={async (v) => {
                  const { error } = await db
                    .from('warehouses')
                    .update({ active: v })
                    .eq('id', w.id);
                  if (!error) onChanged();
                }}
                label={t('console.inventory.activeWarehouse')}
              />
            </li>
          ))}
        </ul>
        {canManage && (
          <form
            className="grid gap-2 border-t border-border pt-3 sm:grid-cols-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const { error } = await db.from('warehouses').insert({
                company_id: companyId,
                site_id: wh.site,
                name: { ar: wh.ar.trim(), en: wh.en.trim() || wh.ar.trim() },
              });
              if (!error) {
                setWh({ ...wh, ar: '', en: '' });
                onChanged();
              }
            }}
          >
            <Field htmlFor="wh-ar" label={t('console.company.nameAr')}>
              <TextInput
                id="wh-ar"
                dir="rtl"
                value={wh.ar}
                onChange={(e) => setWh({ ...wh, ar: e.target.value })}
              />
            </Field>
            <Field htmlFor="wh-en" label={t('console.company.nameEn')}>
              <TextInput
                id="wh-en"
                dir="ltr"
                value={wh.en}
                onChange={(e) => setWh({ ...wh, en: e.target.value })}
              />
            </Field>
            <Field htmlFor="wh-site" label={t('console.site.site')}>
              <select
                id="wh-site"
                value={wh.site}
                onChange={(e) => setWh({ ...wh, site: e.target.value })}
                className={selectClass}
              >
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {name(s.name)}
                  </option>
                ))}
              </select>
            </Field>
            <Button
              type="submit"
              size="console"
              variant="tertiary"
              icon={Plus}
              className="self-end"
              disabled={!wh.ar.trim() || !wh.site}
            >
              {t('console.inventory.addWarehouse')}
            </Button>
          </form>
        )}
      </Card>

      <Card as="section" aria-labelledby="cats" className="flex flex-col gap-3 p-5">
        <SectionTitle id="cats">{t('console.inventory.categories')}</SectionTitle>
        <ul className="grid grid-cols-2 gap-2">
          {categories.map((c) => (
            <li
              key={c.id}
              className="flex items-center gap-2 rounded-lg border border-border p-2 text-label font-semibold"
            >
              <Thumb
                icon={CATEGORY_ICON[c.icon as ItemCategory] ?? CATEGORY_ICON.consumables}
                size={32}
              />
              {name(c.name)}
            </li>
          ))}
        </ul>
        {canManage && (
          <form
            className="flex flex-col gap-2 border-t border-border pt-3"
            onSubmit={async (e) => {
              e.preventDefault();
              const { error } = await db.from('item_categories').insert({
                company_id: companyId,
                name: { ar: cat.ar.trim(), en: cat.en.trim() || cat.ar.trim() },
                icon: cat.icon,
                sort: categories.length,
              });
              if (!error) {
                setCat({ ...cat, ar: '', en: '' });
                onChanged();
              }
            }}
          >
            <div className="grid gap-2 sm:grid-cols-2">
              <Field htmlFor="cat-ar" label={t('console.company.nameAr')}>
                <TextInput
                  id="cat-ar"
                  dir="rtl"
                  value={cat.ar}
                  onChange={(e) => setCat({ ...cat, ar: e.target.value })}
                />
              </Field>
              <Field htmlFor="cat-en" label={t('console.company.nameEn')}>
                <TextInput
                  id="cat-en"
                  dir="ltr"
                  value={cat.en}
                  onChange={(e) => setCat({ ...cat, en: e.target.value })}
                />
              </Field>
            </div>
            <fieldset className="flex flex-col gap-2">
              <legend className="text-label font-semibold">{t('console.inventory.icon')}</legend>
              <div className="flex flex-wrap gap-1.5">
                {ICONS.map((ic) => {
                  const Icon = CATEGORY_ICON[ic];
                  return (
                    <button
                      key={ic}
                      type="button"
                      aria-pressed={cat.icon === ic}
                      aria-label={t(`console.inventory.icons.${ic}`)}
                      title={t(`console.inventory.icons.${ic}`)}
                      onClick={() => setCat({ ...cat, icon: ic })}
                      className={
                        cat.icon === ic
                          ? 'inline-flex size-11 items-center justify-center rounded-lg border-2 border-primary bg-primary-subtle text-primary'
                          : 'inline-flex size-11 items-center justify-center rounded-lg border border-border bg-surface text-text-secondary'
                      }
                    >
                      <Icon aria-hidden size={20} />
                    </button>
                  );
                })}
              </div>
            </fieldset>
            <Button
              type="submit"
              size="console"
              variant="tertiary"
              icon={Plus}
              className="self-start"
              disabled={!cat.ar.trim()}
            >
              {t('console.inventory.addCategory')}
            </Button>
          </form>
        )}
      </Card>

      <Card as="section" aria-labelledby="units" className="flex flex-col gap-3 p-5 lg:col-span-2">
        <SectionTitle id="units">{t('console.inventory.units')}</SectionTitle>
        <p className="text-label text-text-secondary">{t('console.inventory.unitsHint')}</p>
        <ul className="flex flex-wrap gap-2">
          {units.map((u) => (
            <li key={u.id} className="rounded-full border border-border px-3 py-1 text-label">
              <span className="font-semibold">{unitLabel(u.id)}</span>{' '}
              <span className="text-caption text-text-secondary">
                {t(`console.inventory.dimensions.${u.dimension as 'mass'}`)}
              </span>
            </li>
          ))}
        </ul>
        {canManage && (
          <form
            className="grid gap-2 border-t border-border pt-3 sm:grid-cols-[1fr_1fr_auto_auto_auto] sm:items-end"
            onSubmit={async (e) => {
              e.preventDefault();
              // رمز داخلي لاتيني فريد؛ الاسم الظاهر هو ما كتبه المستخدم
              const code = `u${Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => String.fromCharCode(97 + (b % 26))).join('')}`;
              const { error } = await db.from('units').insert({
                company_id: companyId,
                code,
                name: { ar: unit.ar.trim(), en: unit.en.trim() || unit.ar.trim() },
                dimension: unit.dimension,
                to_base: unit.dimension === 'pack' ? 1 : Number(unit.toBase),
              });
              if (!error) {
                setUnit({ ...unit, ar: '', en: '' });
                onChanged();
              }
            }}
          >
            <Field htmlFor="un-ar" label={t('console.company.nameAr')}>
              <TextInput
                id="un-ar"
                dir="rtl"
                value={unit.ar}
                onChange={(e) => setUnit({ ...unit, ar: e.target.value })}
              />
            </Field>
            <Field htmlFor="un-en" label={t('console.company.nameEn')}>
              <TextInput
                id="un-en"
                dir="ltr"
                value={unit.en}
                onChange={(e) => setUnit({ ...unit, en: e.target.value })}
              />
            </Field>
            <Field htmlFor="un-dim" label={t('console.inventory.dimension')}>
              <select
                id="un-dim"
                value={unit.dimension}
                onChange={(e) =>
                  setUnit({ ...unit, dimension: e.target.value as typeof unit.dimension })
                }
                className={selectClass}
              >
                {DIMENSIONS.map((d) => (
                  <option key={d} value={d}>
                    {t(`console.inventory.dimensions.${d}`)}
                  </option>
                ))}
              </select>
            </Field>
            {unit.dimension !== 'pack' && (
              <Field htmlFor="un-base" label={t(`console.inventory.toBase.${unit.dimension}`)}>
                <TextInput
                  id="un-base"
                  type="number"
                  min={0}
                  step="any"
                  value={unit.toBase}
                  onChange={(e) => setUnit({ ...unit, toBase: e.target.value })}
                  className="w-28"
                />
              </Field>
            )}
            <Button
              type="submit"
              size="console"
              variant="tertiary"
              icon={Plus}
              disabled={
                !unit.ar.trim() || (unit.dimension !== 'pack' && !(Number(unit.toBase) > 0))
              }
            >
              {t('console.inventory.addUnit')}
            </Button>
          </form>
        )}
      </Card>
    </div>
  );
}
