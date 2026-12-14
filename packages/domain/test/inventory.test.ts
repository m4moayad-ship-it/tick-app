import { describe, expect, it } from 'vitest';
import {
  fefoOrder,
  fefoPlan,
  stockState,
  toStockQty,
  type BatchLike,
  type UnitDef,
} from '../src/inventory.ts';

const g: UnitDef = { id: 'g', dimension: 'mass', toBase: 1 };
const kg: UnitDef = { id: 'kg', dimension: 'mass', toBase: 1000 };
const l: UnitDef = { id: 'l', dimension: 'volume', toBase: 1000 };
const box: UnitDef = { id: 'box', dimension: 'pack', toBase: 1 };
const pcs: UnitDef = { id: 'pcs', dimension: 'count', toBase: 1 };

describe('unit conversion', () => {
  it('converts within the same dimension', () => {
    expect(toStockQty(500, g, kg)).toBe(0.5);
    expect(toStockQty(2, kg, g)).toBe(2000);
  });
  it('uses the item factor for packs', () => {
    expect(toStockQty(2, box, kg, { box: 10 })).toBe(20);
  });
  it('refuses conversions it cannot know', () => {
    expect(toStockQty(1, box, kg)).toBeNull();
    expect(toStockQty(1, pcs, kg)).toBeNull();
    expect(toStockQty(1, l, kg)).toBeNull();
  });
});

const today = '2026-11-13';
const batches: BatchLike[] = [
  { id: 'later', qty: 30, expiresOn: '2026-11-23', receivedAt: '2026-11-01' },
  { id: 'soon', qty: 20, expiresOn: '2026-11-16', receivedAt: '2026-11-05' },
  { id: 'never', qty: 50, expiresOn: null, receivedAt: '2026-10-01' },
  { id: 'old', qty: 100, expiresOn: '2026-11-12', receivedAt: '2026-09-01' },
  { id: 'empty', qty: 0, expiresOn: '2026-11-14', receivedAt: '2026-11-01' },
];

describe('FEFO', () => {
  it('orders by nearest expiry, then no expiry, and skips expired or empty batches', () => {
    expect(fefoOrder(batches, today).map((b) => b.id)).toEqual(['soon', 'later', 'never']);
  });
  it('allocates across batches', () => {
    expect(fefoPlan(batches, 25, today)).toEqual({
      allocations: [
        { batchId: 'soon', qty: 20 },
        { batchId: 'later', qty: 5 },
      ],
      short: 0,
    });
  });
  it('reports the shortage and never touches expired stock', () => {
    expect(fefoPlan(batches, 120, today).short).toBe(20);
  });
  it('treats the expiry date itself as still valid', () => {
    expect(
      fefoOrder([{ id: 'x', qty: 1, expiresOn: today, receivedAt: today }], today),
    ).toHaveLength(1);
  });
});

describe('stock state', () => {
  it('counts only unexpired stock as on hand', () => {
    const s = stockState(batches, 40, 3, today);
    expect(s.onHand).toBe(100);
    expect(s.expiredQty).toBe(100);
    expect(s.nextExpiry).toBe('2026-11-16');
    expect(s.badges).toEqual(['expired', 'nearExpiry', 'inStock']);
  });
  it('flags low stock below the minimum', () => {
    expect(stockState([{ qty: 5, expiresOn: null }], 10, 3, today).badges).toEqual(['low']);
  });
  it('does not flag expiry outside the alert window', () => {
    expect(stockState([{ qty: 5, expiresOn: '2026-11-30' }], 0, 3, today).badges).toEqual([
      'inStock',
    ]);
  });
});
