import { describe, expect, it } from 'vitest';
import { effectiveOpTime, uuidv7, wasOffline } from '../src/offline.ts';

const now = new Date('2026-11-15T12:00:00Z');
const ago = (min: number) => new Date(now.getTime() - min * 60_000);

describe('offline (mirror of app.op_now / app.op_offline)', () => {
  it('uses the device time inside the window', () => {
    expect(effectiveOpTime(ago(180), now)).toEqual(ago(180));
    expect(effectiveOpTime(null, now)).toEqual(now);
  });

  it('clamps an old or future device time', () => {
    expect(effectiveOpTime(ago(5 * 24 * 60), now)).toEqual(ago(48 * 60));
    expect(effectiveOpTime(new Date(now.getTime() + 86_400_000), now)).toEqual(now);
  });

  it('counts more than two minutes old as offline', () => {
    expect(wasOffline(ago(1), now)).toBe(false);
    expect(wasOffline(ago(20), now)).toBe(true);
    expect(wasOffline(null, now)).toBe(false);
  });

  it('makes time-ordered UUIDv7 keys', () => {
    const a = uuidv7(1_700_000_000_000);
    const b = uuidv7(1_700_000_000_001);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(a < b).toBe(true);
    expect(uuidv7(1_700_000_000_000, () => new Uint8Array(16)).slice(0, 13)).toBe(a.slice(0, 13));
  });
});
