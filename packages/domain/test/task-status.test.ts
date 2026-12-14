import { describe, expect, it } from 'vitest';
import {
  TASK_STATUSES,
  TASK_TRANSITIONS,
  TERMINAL_STATUSES,
  canTransition,
  isLate,
  nextStatuses,
} from '../src/task-status.ts';

const worker = new Set(['task.execute']);
const supervisor = new Set(['task.execute', 'task.approve', 'readiness.override', 'task.cancel']);

describe('task state machine', () => {
  it('has no duplicate transitions', () => {
    const pairs = TASK_TRANSITIONS.map((t) => `${t.from}->${t.to}`);
    expect(new Set(pairs).size).toBe(pairs.length);
  });

  it('never leaves a terminal status', () => {
    for (const s of TERMINAL_STATUSES) expect(nextStatuses(s)).toEqual([]);
  });

  it('every non-terminal status can be cancelled', () => {
    for (const s of TASK_STATUSES.filter((x) => !TERMINAL_STATUSES.includes(x))) {
      expect(nextStatuses(s)).toContain('cancelled');
    }
  });

  it('every status is reachable from new', () => {
    const seen = new Set(['new']);
    const queue = ['new'] as (typeof TASK_STATUSES)[number][];
    while (queue.length) {
      for (const next of nextStatuses(queue.shift()!)) {
        if (!seen.has(next)) {
          seen.add(next);
          queue.push(next);
        }
      }
    }
    expect([...seen].sort()).toEqual([...TASK_STATUSES].sort());
  });

  it('only the system decides readiness', () => {
    expect(canTransition('checking', 'ready', { permissions: supervisor, online: true })).toEqual({
      ok: false,
      error: 'forbidden',
    });
    expect(
      canTransition('checking', 'ready', { permissions: new Set(), isSystem: true, online: true })
        .ok,
    ).toBe(true);
  });

  it('a worker cannot override a blocked task', () => {
    expect(
      canTransition('blocked', 'ready', { permissions: worker, online: true, reason: 'x' }),
    ).toEqual({
      ok: false,
      error: 'forbidden',
    });
  });

  it('override requires a reason', () => {
    expect(canTransition('blocked', 'ready', { permissions: supervisor, online: true })).toEqual({
      ok: false,
      error: 'reason_required',
    });
    expect(
      canTransition('blocked', 'ready', {
        permissions: supervisor,
        online: true,
        reason: 'بديل متوفر',
      }).ok,
    ).toBe(true);
  });

  it('starting a task needs a connection, submitting for approval does not', () => {
    expect(canTransition('ready', 'in_progress', { permissions: worker, online: false })).toEqual({
      ok: false,
      error: 'offline',
    });
    expect(
      canTransition('in_progress', 'pending_approval', { permissions: worker, online: false }).ok,
    ).toBe(true);
  });

  it('cannot skip readiness', () => {
    expect(canTransition('new', 'in_progress', { permissions: supervisor, online: true })).toEqual({
      ok: false,
      error: 'not_allowed',
    });
  });
});

describe('isLate', () => {
  const due = new Date('2026-11-12T06:00:00Z');
  const after = new Date('2026-11-12T06:10:00Z');

  it('flags unfinished work past its due time', () => {
    expect(isLate('blocked', due, after)).toBe(true);
    expect(isLate('ready', due, after)).toBe(true);
  });

  it('does not flag finished, cancelled or waiting-for-approval work', () => {
    expect(isLate('completed', due, after)).toBe(false);
    expect(isLate('cancelled', due, after)).toBe(false);
    expect(isLate('pending_approval', due, after)).toBe(false);
  });

  it('is not late before the due time', () => {
    expect(isLate('new', due, new Date('2026-11-12T05:59:00Z'))).toBe(false);
  });
});
