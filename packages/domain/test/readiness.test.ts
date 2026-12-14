import { describe, expect, it } from 'vitest';
import { evaluateReadiness, scaleQuantity, type Requirement } from '../src/readiness.ts';

const now = new Date('2026-11-12T06:00:00Z');

const rice: Requirement = {
  id: 'r1',
  kind: 'material',
  itemId: 'rice',
  required: 25,
  available: 25,
  unit: 'kg',
};
const pot: Requirement = { id: 'r2', kind: 'asset', assetId: 'pot', condition: 'ok' };
const photo: Requirement = { id: 'r3', kind: 'condition_photo', photo: 'verified' };
const health: Requirement = {
  id: 'r4',
  kind: 'person_qualification',
  documentType: 'health_certificate',
  expiresAt: '2027-03-01T00:00:00Z',
};

describe('evaluateReadiness', () => {
  it('is ready only when every requirement is met', () => {
    const result = evaluateReadiness([rice, pot, photo, health], now);
    expect(result).toMatchObject({ outcome: 'ready', met: 4, total: 4 });
  });

  it('blocks on a material shortage and reports the missing amount', () => {
    const result = evaluateReadiness([{ ...rice, available: 20.2 } as Requirement, pot], now);
    expect(result.outcome).toBe('blocked');
    expect(result.items[0]).toMatchObject({ state: 'missing', reason: 'shortage', shortage: 4.8 });
    expect(result.met).toBe(1);
  });

  it('blocks on broken equipment and expired calibration', () => {
    expect(
      evaluateReadiness([{ ...pot, condition: 'broken' } as Requirement], now).items[0]?.reason,
    ).toBe('broken');
    const expiredCal = { ...pot, calibrationDueAt: '2026-11-01T00:00:00Z' } as Requirement;
    expect(evaluateReadiness([expiredCal], now).items[0]?.reason).toBe('calibration_expired');
  });

  it('blocks when the worker document has expired (e.g. airport access permit)', () => {
    const expiredDoc = { ...health, expiresAt: '2026-11-12T05:59:00Z' } as Requirement;
    expect(evaluateReadiness([expiredDoc], now)).toMatchObject({ outcome: 'blocked' });
  });

  it('is "checking" when nothing is missing but a photo is still needed', () => {
    const result = evaluateReadiness([rice, { ...photo, photo: 'missing' } as Requirement], now);
    expect(result.outcome).toBe('checking');
    expect(result.items[1]).toMatchObject({ state: 'pending', reason: 'photo_required' });
  });

  it('a missing item wins over a pending one', () => {
    const result = evaluateReadiness(
      [{ ...rice, available: 0 } as Requirement, { ...photo, photo: 'missing' } as Requirement],
      now,
    );
    expect(result.outcome).toBe('blocked');
  });

  it('groups requirements for the readiness screen', () => {
    const groups = evaluateReadiness([rice, pot, photo, health], now).items.map((i) => i.group);
    expect(groups).toEqual(['materials', 'tools', 'cleanliness', 'person']);
  });

  it('an empty requirement list is ready', () => {
    expect(evaluateReadiness([], now)).toMatchObject({ outcome: 'ready', met: 0, total: 0 });
  });
});

describe('scaleQuantity', () => {
  it('multiplies per-unit quantity by task size without float noise', () => {
    expect(scaleQuantity(0.2, 250)).toBe(50);
    expect(scaleQuantity(0.1, 3)).toBe(0.3);
  });

  it('rejects negative values', () => {
    expect(() => scaleQuantity(-1, 10)).toThrow(RangeError);
  });
});

describe('equipment availability (phase 6)', () => {
  it('blocks when no equipment of the kind exists at the site', () => {
    const r = evaluateReadiness(
      [{ id: 'a', kind: 'asset', assetId: 'x', condition: 'unavailable' }],
      new Date('2026-11-15T08:00:00Z'),
    );
    expect(r.outcome).toBe('blocked');
    expect(r.items[0]!.reason).toBe('unavailable');
  });
});
