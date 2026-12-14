'use client';

import type { Locale } from '@tick/i18n';
import type { Tables } from '@tick/db-types';
import { stockState, type StockState, type UnitDef } from '@tick/domain';
import { useLocale, useTranslations } from 'next-intl';
import { useSession } from '@/components/session-provider';
import { lt, type ItemCategory, type LocalizedText } from '@/demo/types';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useDb } from '@/lib/use-db';

export type Unit = Tables<'units'>;
export type Category = Tables<'item_categories'>;
export type Warehouse = Tables<'warehouses'>;
export type Batch = Tables<'batches'>;
export type ItemRow = Tables<'items'> & {
  item_units: Array<{ unit_id: string; factor: number }>;
  batches: Batch[];
};

/** وحدات النظام الافتراضية لها ترجمة في كل اللغات؛ الوحدات المخصصة باسمها المخزّن. */
const BUILT_IN_UNITS = new Set(['kg', 'g', 'l', 'pcs', 'box', 'can', 'tray', 'set']);

export function unitDef(u: Unit): UnitDef {
  return { id: u.id, dimension: u.dimension as UnitDef['dimension'], toBase: Number(u.to_base) };
}

/** اليوم بتوقيت الرياض (YYYY-MM-DD) — نفس منطق app.company_today في القاعدة. */
export function riyadhDay(now = new Date()): string {
  return new Date(now.getTime() + 3 * 3_600_000).toISOString().slice(0, 10);
}

/** رابط صورة من مخزن الشركة العام */
export function assetUrl(path: string | null | undefined): string | null {
  return path
    ? supabaseBrowser().storage.from('company-assets').getPublicUrl(path).data.publicUrl
    : null;
}

/**
 * بيانات المخزون للشركة النشطة: الوحدات والتصنيفات والمستودعات والأصناف بدفعاتها.
 * الدفعات تظهر فقط لمن عنده inventory.view (RLS)؛ غيره يرى الأصناف بدون أرصدة.
 */
export function useInventory() {
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  const units = useDb<Unit[]>(co && `units:${co}`, (db) =>
    db.from('units').select('*').eq('company_id', co!).order('to_base'),
  );
  const categories = useDb<Category[]>(co && `cats:${co}`, (db) =>
    db.from('item_categories').select('*').eq('company_id', co!).order('sort'),
  );
  const warehouses = useDb<Warehouse[]>(co && `whs:${co}`, (db) =>
    db.from('warehouses').select('*').eq('company_id', co!).order('created_at'),
  );
  const items = useDb<ItemRow[]>(co && `items:${co}`, (db) =>
    db
      .from('items')
      .select('*, item_units(unit_id, factor), batches(*)')
      .eq('company_id', co!)
      .order('created_at'),
  );
  const can = useDb<{ view: boolean; issue: boolean; manage: boolean }>(
    co && `inv-perms:${co}`,
    async (db) => {
      const [view, issue, manage] = await Promise.all(
        ['inventory.view', 'inventory.issue', 'inventory.manage'].map((perm) =>
          db.rpc('i_can', { perm }),
        ),
      );
      return {
        data: {
          view: Boolean(view?.data),
          issue: Boolean(issue?.data),
          manage: Boolean(manage?.data),
        },
        error: null,
      };
    },
  );
  const reload = () => {
    items.reload();
    warehouses.reload();
    categories.reload();
    units.reload();
  };
  const loading = !units.data || !categories.data || !warehouses.data || !items.data || !can.data;
  const error = units.error ?? categories.error ?? warehouses.error ?? items.error;
  return {
    units,
    categories,
    warehouses,
    items,
    can: can.data,
    reload,
    loading,
    error,
    companyId: co,
  };
}

export function stateOf(item: ItemRow, today: string): StockState {
  return stockState(
    item.batches.map((b) => ({ qty: Number(b.qty_on_hand), expiresOn: b.expires_on })),
    Number(item.min_qty),
    item.expiry_alert_days,
    today,
  );
}

export function useUnitLabel(units: Unit[] | null) {
  const t = useTranslations('units');
  const locale = useLocale() as Locale;
  return (unitId: string | null | undefined) => {
    const u = units?.find((x) => x.id === unitId);
    if (!u) return '';
    return BUILT_IN_UNITS.has(u.code) ? t(u.code as 'kg') : lt(u.name as LocalizedText, locale);
  };
}

export function categoryIcon(cats: Category[] | null, id: string | null): ItemCategory {
  return (cats?.find((c) => c.id === id)?.icon ?? 'consumables') as ItemCategory;
}

/** أخطاء دوال المخزون (raise exception في القاعدة) إلى مفاتيح الترجمة */
export const INVENTORY_ERRORS = [
  'insufficient_stock',
  'unit_not_convertible',
  'invalid_quantity',
  'reason_required',
  'module_disabled',
  'item_not_found',
  'batch_not_found',
  'warehouse_not_found',
] as const;
export type InventoryError = (typeof INVENTORY_ERRORS)[number] | 'not_allowed' | 'failed';

export function inventoryError(
  e: { message: string; code?: string } | null,
): InventoryError | null {
  if (!e) return null;
  const known = INVENTORY_ERRORS.find((k) => e.message.includes(k));
  if (known) return known;
  return e.code === '42501' ? 'not_allowed' : 'failed';
}

/** مفتاح عملية واحد لكل محاولة: إعادة الإرسال بنفس المفتاح لا تكرر الحركة في القاعدة. */
export function operationKey(): string {
  return crypto.randomUUID();
}
