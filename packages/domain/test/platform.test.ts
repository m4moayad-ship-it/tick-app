import { describe, expect, it } from 'vitest';
import {
  bytesParts,
  capacityLevel,
  contractStage,
  daysBetween,
  isInactive,
  platformAlerts,
  riyadhDay,
  selectCompanies,
  type PlatformCompanyRow,
} from '../src/platform.ts';

const NOW = new Date('2026-11-19T09:00:00Z');

function row(over: Partial<PlatformCompanyRow> = {}): PlatformCompanyRow {
  return {
    id: 'c1',
    name: { ar: 'شركة', en: 'Co' },
    status: 'active',
    seat_limit: 10,
    seats_used: 3,
    managers: 1,
    created_at: '2026-01-01T00:00:00Z',
    contract_ends: null,
    auto_suspend: false,
    last_activity: '2026-11-19T08:00:00Z',
    open_support: 0,
    late: 0,
    active_7d: 2,
    ...over,
  };
}

describe('dates in Riyadh', () => {
  it('counts whole days', () => {
    expect(daysBetween('2026-11-19', '2026-12-19')).toBe(30);
    expect(daysBetween('2026-11-19', '2026-11-18')).toBe(-1);
  });
  it('rolls the day at Riyadh midnight (21:00 UTC)', () => {
    expect(riyadhDay(new Date('2026-11-19T20:59:00Z'))).toBe('2026-11-19');
    expect(riyadhDay(new Date('2026-11-19T21:00:00Z'))).toBe('2026-11-20');
  });
});

describe('capacity (warning at 70%, critical at 90%)', () => {
  it('levels', () => {
    expect(capacityLevel(69, 100)).toBe('ok');
    expect(capacityLevel(70, 100)).toBe('warning');
    expect(capacityLevel(90, 100)).toBe('critical');
  });
  it('formats bytes', () => {
    expect(bytesParts(1536)).toEqual({ value: 1.5, unit: 'KB' });
    expect(bytesParts(500 * 1024 * 1024)).toEqual({ value: 500, unit: 'MB' });
  });
});

describe('contract reminders at 30, 7 and 1 days', () => {
  it('no reminder far from the end or without an end', () => {
    expect(contractStage('2027-01-30', '2026-11-19')).toBeNull();
    expect(contractStage(null, '2026-11-19')).toBeNull();
  });
  it('steps', () => {
    expect(contractStage('2026-12-19', '2026-11-19')).toEqual({
      kind: 'ending',
      days: 30,
      step: 30,
    });
    expect(contractStage('2026-11-26', '2026-11-19')).toEqual({ kind: 'ending', days: 7, step: 7 });
    expect(contractStage('2026-11-20', '2026-11-19')).toEqual({ kind: 'ending', days: 1, step: 1 });
    expect(contractStage('2026-11-19', '2026-11-19')).toEqual({ kind: 'ending', days: 0, step: 1 });
  });
  it('after the end: grace left before the daily job suspends (ends_on + grace < today)', () => {
    expect(contractStage('2026-11-18', '2026-11-19', { autoSuspend: true, graceDays: 1 })).toEqual({
      kind: 'ended',
      days: -1,
      graceLeft: 1,
    });
    expect(contractStage('2026-11-17', '2026-11-19', { autoSuspend: true, graceDays: 1 })).toEqual({
      kind: 'ended',
      days: -2,
      graceLeft: 0,
    });
    expect(contractStage('2026-11-17', '2026-11-19')?.kind).toBe('ended');
  });
});

describe('inactive companies', () => {
  it('a new company is not inactive', () => {
    expect(isInactive(null, '2026-11-15T00:00:00Z', NOW)).toBe(false);
  });
  it('no activity for 7 days', () => {
    expect(isInactive('2026-11-11T00:00:00Z', '2026-01-01T00:00:00Z', NOW)).toBe(true);
    expect(isInactive('2026-11-13T00:00:00Z', '2026-01-01T00:00:00Z', NOW)).toBe(false);
  });
});

describe('overview alerts', () => {
  it('orders critical first and skips suspended companies except support', () => {
    const alerts = platformAlerts(
      [
        row({ id: 'a', contract_ends: '2026-12-10' }),
        row({ id: 'b', contract_ends: '2026-11-20', seats_used: 10 }),
        row({ id: 'c', status: 'suspended', contract_ends: '2026-11-01', open_support: 1 }),
        row({ id: 'd', managers: 0 }),
        row({ id: 'e', last_activity: '2026-10-01T00:00:00Z' }),
      ],
      { db_bytes: 460 * 1024 * 1024, db_limit: 500 * 1024 * 1024, files_bytes: 0, files_limit: 1 },
      NOW,
    );
    expect(alerts.map((a) => a.kind)).toEqual([
      'capacity',
      'contract_ending',
      'seats_full',
      'support',
      'contract_ending',
      'no_manager',
      'inactive',
    ]);
    expect(alerts[1]).toMatchObject({ companyId: 'b', level: 'critical', days: 1 });
    expect(alerts.find((a) => a.kind === 'contract_ending' && a.companyId === 'a')?.level).toBe(
      'info',
    );
  });
});

describe('companies table', () => {
  const rows = [
    row({
      id: 'a',
      name: 'الأفق',
      created_at: '2026-03-01T00:00:00Z',
      contract_ends: '2027-05-01',
    }),
    row({ id: 'b', name: 'البدر', status: 'suspended', created_at: '2026-02-01T00:00:00Z' }),
    row({
      id: 'c',
      name: 'Cedar',
      contract_ends: '2026-12-01',
      last_activity: '2026-10-01T00:00:00Z',
    }),
  ];
  const base = { query: '', filter: 'all' as const, sort: 'name' as const, desc: false, now: NOW };
  const nameOf = (r: PlatformCompanyRow) => String(r.name);
  it('searches by name', () => {
    expect(selectCompanies(rows, { ...base, nameOf, query: 'ced' }).map((r) => r.id)).toEqual([
      'c',
    ]);
  });
  it('filters', () => {
    expect(
      selectCompanies(rows, { ...base, nameOf, filter: 'suspended' }).map((r) => r.id),
    ).toEqual(['b']);
    expect(selectCompanies(rows, { ...base, nameOf, filter: 'ending' }).map((r) => r.id)).toEqual([
      'c',
    ]);
    expect(selectCompanies(rows, { ...base, nameOf, filter: 'inactive' }).map((r) => r.id)).toEqual(
      ['c'],
    );
  });
  it('sorts by contract end, missing last', () => {
    expect(selectCompanies(rows, { ...base, nameOf, sort: 'contract' }).map((r) => r.id)).toEqual([
      'c',
      'a',
      'b',
    ]);
    expect(
      selectCompanies(rows, { ...base, nameOf, sort: 'created', desc: true }).map((r) => r.id),
    ).toEqual(['a', 'b', 'c']);
  });
});
