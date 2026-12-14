import { describe, expect, it } from 'vitest';
import { accuracyAccepted, earlyMinutes, lateMinutes, suspicionFlags } from '../src/attendance.ts';

const at = (iso: string) => new Date(iso);

describe('attendance (mirror of public.attendance_check_in)', () => {
  it('accepts accuracy up to the limit and refuses unknown accuracy', () => {
    expect(accuracyAccepted(20)).toBe(true);
    expect(accuracyAccepted(100)).toBe(true);
    expect(accuracyAccepted(140)).toBe(false);
    expect(accuracyAccepted(null)).toBe(false);
    expect(accuracyAccepted(60, 50)).toBe(false);
  });

  it('counts lateness after the grace period', () => {
    const start = at('2026-11-14T05:00:00+03:00');
    expect(lateMinutes(at('2026-11-14T05:04:00+03:00'), start, 5)).toBe(0);
    expect(lateMinutes(at('2026-11-14T05:17:30+03:00'), start, 5)).toBe(12);
    expect(lateMinutes(at('2026-11-14T04:40:00+03:00'), start, 5)).toBe(0);
  });

  it('counts leaving early', () => {
    expect(earlyMinutes(at('2026-11-14T12:30:00+03:00'), at('2026-11-14T13:00:00+03:00'))).toBe(30);
    expect(earlyMinutes(at('2026-11-14T13:10:00+03:00'), at('2026-11-14T13:00:00+03:00'))).toBe(0);
  });

  const base = {
    lat: 21.4,
    lng: 39.85,
    accuracyM: 12,
    positionAgeS: 5,
    now: at('2026-11-14T06:00:00Z'),
  };

  it('flags a perfect accuracy (likely a fake location app) and an old position', () => {
    expect(suspicionFlags({ ...base, accuracyM: 1, previous: null })).toEqual(['mock_location']);
    expect(suspicionFlags({ ...base, positionAgeS: 600, previous: null })).toEqual([
      'stale_position',
    ]);
  });

  it('flags the exact same coordinates as last time', () => {
    expect(
      suspicionFlags({
        ...base,
        previous: { lat: 21.4, lng: 39.85, at: at('2026-11-13T06:00:00Z') },
      }),
    ).toEqual(['repeated_position']);
  });

  it('flags an impossible jump: Riyadh to Makkah in 30 minutes', () => {
    expect(
      suspicionFlags({
        ...base,
        previous: { lat: 24.71, lng: 46.68, at: at('2026-11-14T05:30:00Z') },
      }),
    ).toEqual(['impossible_speed']);
  });

  it('passes a normal day', () => {
    expect(
      suspicionFlags({
        ...base,
        previous: { lat: 21.4012, lng: 39.8511, at: at('2026-11-13T15:00:00Z') },
      }),
    ).toEqual([]);
  });
});
