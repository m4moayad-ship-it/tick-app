/**
 * المخزون: مرآة دوال القاعدة في supabase/migrations/20261113100000_inventory.sql.
 * الواجهة تستخدمها للمعاينة (اقتراح الدفعة، تلميح التحويل، الشارات)؛ والقاعدة هي الحَكَم دائماً.
 */
export type UnitDimension = 'mass' | 'volume' | 'count' | 'pack';

export interface UnitDef {
  id: string;
  dimension: UnitDimension;
  /** كم وحدة أساس (غ، مل، حبة) في هذه الوحدة */
  toBase: number;
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/**
 * يحوّل كمية بأي وحدة إلى وحدة رصيد الصنف. null إذا لا يوجد تحويل:
 * نفس الوحدة ← كما هي؛ معامل خاص بالصنف (1 كرتون = 10 كغ) ← يُضرب؛ نفس البعد (غ ↔ كغ) ← بالأساس؛
 * وحدات التعبئة لا تتحول إلا بمعامل الصنف.
 */
export function toStockQty(
  qty: number,
  unit: UnitDef,
  stockUnit: UnitDef,
  itemFactors: Readonly<Record<string, number>> = {},
): number | null {
  if (unit.id === stockUnit.id) return round3(qty);
  const factor = itemFactors[unit.id];
  if (factor !== undefined) return round3(qty * factor);
  if (unit.dimension === stockUnit.dimension && unit.dimension !== 'pack') {
    return round3((qty * unit.toBase) / stockUnit.toBase);
  }
  return null;
}

export interface BatchLike {
  id: string;
  qty: number;
  /** YYYY-MM-DD أو null لصنف بلا انتهاء */
  expiresOn: string | null;
  receivedAt: string;
}

/** منتهية إذا كان تاريخها قبل اليوم (تاريخ الانتهاء نفسه ما زال صالحاً). */
export function isExpired(b: Pick<BatchLike, 'expiresOn'>, today: string): boolean {
  return b.expiresOn !== null && b.expiresOn < today;
}

/** ترتيب الصرف: الأقرب انتهاءً، ثم بلا انتهاء، ثم الأقدم استلاماً. */
export function fefoOrder<T extends BatchLike>(batches: readonly T[], today: string): T[] {
  return batches
    .filter((b) => b.qty > 0 && !isExpired(b, today))
    .sort(
      (a, b) =>
        (a.expiresOn ?? '9999-12-31').localeCompare(b.expiresOn ?? '9999-12-31') ||
        a.receivedAt.localeCompare(b.receivedAt) ||
        a.id.localeCompare(b.id),
    );
}

export interface FefoPlan {
  allocations: Array<{ batchId: string; qty: number }>;
  /** الناقص بعد كل المتاح (0 = يكفي) */
  short: number;
}

export function fefoPlan(batches: readonly BatchLike[], qty: number, today: string): FefoPlan {
  let need = round3(qty);
  const allocations: FefoPlan['allocations'] = [];
  for (const b of fefoOrder(batches, today)) {
    if (need <= 0) break;
    const take = Math.min(need, b.qty);
    allocations.push({ batchId: b.id, qty: round3(take) });
    need = round3(need - take);
  }
  return { allocations, short: Math.max(0, need) };
}

export type StockBadge = 'inStock' | 'low' | 'nearExpiry' | 'expired';

export interface StockState {
  onHand: number;
  expiredQty: number;
  nextExpiry: string | null;
  badges: StockBadge[];
}

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** حالة الصنف وشاراته (البرومبت §10.7.12)، بنفس قواعد تنبيهات القاعدة. */
export function stockState(
  batches: readonly Pick<BatchLike, 'qty' | 'expiresOn'>[],
  minQty: number,
  alertDays: number,
  today: string,
): StockState {
  const live = batches.filter((b) => b.qty > 0);
  const valid = live.filter((b) => !isExpired(b, today));
  const onHand = round3(valid.reduce((n, b) => n + b.qty, 0));
  const expiredQty = round3(live.filter((b) => isExpired(b, today)).reduce((n, b) => n + b.qty, 0));
  const limit = addDays(today, alertDays);
  const nextExpiry =
    valid
      .map((b) => b.expiresOn)
      .filter((d): d is string => d !== null)
      .sort()[0] ?? null;
  const badges: StockBadge[] = [];
  if (expiredQty > 0) badges.push('expired');
  if (nextExpiry !== null && nextExpiry <= limit) badges.push('nearExpiry');
  badges.push(onHand < minQty ? 'low' : 'inStock');
  return { onHand, expiredQty, nextExpiry, badges };
}
