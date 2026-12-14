import { describe, expect, it } from 'vitest';
import { HEALTH_JOBS, jobStatus } from '../src/index.ts';

describe('jobStatus', () => {
  const now = new Date('2026-12-12T12:00:00Z');
  const min = (m: number) => new Date(now.getTime() - m * 60_000);
  const base = { exists: true, lastOkAt: min(1), lastFailedAt: null, lateMinutes: 10, now };
  it('is ok within its window and late after it', () => {
    expect(jobStatus(base)).toBe('ok');
    expect(jobStatus({ ...base, lastOkAt: min(11) })).toBe('late');
  });
  it('is failed when the newest run failed, never and missing otherwise', () => {
    expect(jobStatus({ ...base, lastFailedAt: now })).toBe('failed');
    expect(jobStatus({ ...base, lastFailedAt: min(5) })).toBe('ok');
    expect(jobStatus({ ...base, lastOkAt: null })).toBe('never');
    expect(jobStatus({ ...base, exists: false })).toBe('missing');
  });
  it('daily jobs are late only after 26 hours', () => {
    const daily = HEALTH_JOBS.find((j) => j.key === 'backup')!;
    expect(jobStatus({ ...base, lateMinutes: daily.lateMinutes, lastOkAt: min(25 * 60) })).toBe(
      'ok',
    );
    expect(jobStatus({ ...base, lateMinutes: daily.lateMinutes, lastOkAt: min(27 * 60) })).toBe(
      'late',
    );
  });
});
