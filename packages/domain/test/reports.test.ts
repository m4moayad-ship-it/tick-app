import { describe, expect, it } from 'vitest';
import { avoidedHours, delayBucket, pct, startedOnTime } from '../src/reports.ts';

const due = new Date('2026-11-13T07:00:00Z');
const after = (min: number) => new Date(due.getTime() + min * 60_000);

describe('reports (mirror of app.on_time and report_*)', () => {
  it('counts a start within 5 minutes as on time', () => {
    expect(startedOnTime(after(3), due)).toBe(true);
    expect(startedOnTime(after(5), due)).toBe(true);
    expect(startedOnTime(after(6), due)).toBe(false);
    expect(startedOnTime(null, due)).toBe(false);
  });

  it('puts late starts in buckets', () => {
    expect(delayBucket(after(-10), due)).toBe('on_time');
    expect(delayBucket(after(12), due)).toBe('m15');
    expect(delayBucket(after(40), due)).toBe('m60');
    expect(delayBucket(after(90), due)).toBe('over60');
  });

  it('gives no percentage when there is nothing to measure', () => {
    expect(pct(1, 3)).toBe(33);
    expect(pct(0, 0)).toBeNull();
  });

  it('counts only shortages fixed before the task was due as avoided downtime', () => {
    expect(
      avoidedHours([
        { createdAt: after(-300), resolvedAt: after(-120), dueAt: due },
        { createdAt: after(-60), resolvedAt: after(30), dueAt: due },
      ]),
    ).toBe(3);
  });
});
