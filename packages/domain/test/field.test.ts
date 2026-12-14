import { describe, expect, it } from 'vitest';
import {
  breakMinutesValid,
  breakOverdue,
  breakRemainingS,
  deriveState,
  initialRequestStatus,
  nextStaffStatuses,
  outsideFence,
  pinAttempt,
  pinProblem,
  pointCoverage,
  requestProblem,
  stateAfter,
  statusAllowed,
} from '../src/index.ts';

const at = (min: number) => new Date(Date.UTC(2026, 11, 5, 8, 0) + min * 60_000);

describe('status buttons (app.status_allowed)', () => {
  it('starts, takes a break, goes off site, and comes back', () => {
    expect(statusAllowed('none', 'on_duty')).toBe(true);
    expect(statusAllowed('none', 'break')).toBe(false);
    expect(statusAllowed('on_duty', 'break')).toBe(true);
    expect(statusAllowed('on_duty', 'off_site')).toBe(true);
    expect(statusAllowed('on_duty', 'on_duty')).toBe(false);
    expect(statusAllowed('break', 'back')).toBe(true);
    expect(statusAllowed('break', 'off_site')).toBe(false);
    expect(statusAllowed('off_site', 'back')).toBe(true);
    expect(statusAllowed('left', 'on_duty')).toBe(true);
  });
  it('needs an open check-in to start when attendance is on', () => {
    expect(nextStaffStatuses('none', { attendanceOn: true, checkedIn: false })).toEqual([]);
    expect(nextStaffStatuses('none', { attendanceOn: false, checkedIn: false })).toEqual([
      'on_duty',
    ]);
    expect(nextStaffStatuses('on_duty', { attendanceOn: true, checkedIn: true })).toEqual([
      'break',
      'off_site',
    ]);
  });
  it('"back" means on duty again', () => {
    expect(stateAfter('back')).toBe('on_duty');
    expect(stateAfter('break')).toBe('break');
  });
});

describe('current state (app.staff_state)', () => {
  const now = at(600);
  it('uses the last event, or the open check-in alone', () => {
    expect(
      deriveState({
        lastEvent: { status: 'break', at: at(590) },
        attendance: { checkInAt: at(0), checkOutAt: null },
        attendanceOn: true,
        now,
      }),
    ).toEqual({ state: 'break', since: at(590), checkedIn: true });
    expect(
      deriveState({
        lastEvent: null,
        attendance: { checkInAt: at(0), checkOutAt: null },
        attendanceOn: true,
        now,
      }).state,
    ).toBe('on_duty');
  });
  it('a check-out after the last event means left', () => {
    expect(
      deriveState({
        lastEvent: { status: 'back', at: at(300) },
        attendance: { checkInAt: at(0), checkOutAt: at(480) },
        attendanceOn: true,
        now,
      }),
    ).toEqual({ state: 'left', since: at(480), checkedIn: false });
  });
  it('forgets events older than 16 hours', () => {
    expect(
      deriveState({
        lastEvent: { status: 'break', at: at(600 - 17 * 60) },
        attendance: null,
        attendanceOn: false,
        now,
      }).state,
    ).toBe('none');
  });
});

describe('break timer', () => {
  it('counts down and turns overdue after the company limit', () => {
    expect(breakRemainingS(at(0), 60, at(45))).toBe(15 * 60);
    expect(breakOverdue(at(0), 60, at(59))).toBe(false);
    expect(breakOverdue(at(0), 60, at(61))).toBe(true);
  });
  it('accepts 5 to 240 minutes', () => {
    expect(breakMinutesValid(60)).toBe(true);
    expect(breakMinutesValid(4)).toBe(false);
    expect(breakMinutesValid(241)).toBe(false);
    expect(breakMinutesValid(30.5)).toBe(false);
  });
});

describe('point coverage', () => {
  it('is covered, thin, or empty against the minimum', () => {
    const on = { state: 'on_duty' as const, active_now: true };
    const away = { state: 'break' as const, active_now: true };
    expect(pointCoverage([on, on], 2).coverage).toBe('covered');
    expect(pointCoverage([on, away], 2)).toEqual({ coverage: 'thin', present: 1, expected: 2 });
    expect(pointCoverage([away], 1).coverage).toBe('empty');
    expect(pointCoverage([], 1).coverage).toBe('empty');
  });
  it('counts a temp worker as present and ignores people off shift', () => {
    expect(pointCoverage([{ state: 'temp', active_now: true }], 1).coverage).toBe('covered');
    expect(pointCoverage([{ state: 'none', active_now: false }], 1).coverage).toBe('idle');
  });
});

describe('kiosk PIN (app.pin_weak, kiosk_open)', () => {
  it('needs 4 digits that are not repeated or in a row', () => {
    expect(pinProblem('2580')).toBeNull();
    expect(pinProblem('123')).toBe('format');
    expect(pinProblem('12a4')).toBe('format');
    expect(pinProblem('1111')).toBe('weak');
    expect(pinProblem('1234')).toBe('weak');
    expect(pinProblem('6789')).toBe('weak');
    expect(pinProblem('9876')).toBe('weak');
    expect(pinProblem('3210')).toBe('weak');
  });
  it('locks the person after 5 wrong tries', () => {
    const now = at(0);
    expect(pinAttempt({ userFails: 0, kioskFails: 0, kioskWindowAt: null, now })).toEqual({
      userFails: 1,
      kioskFails: 1,
      result: 'wrong_pin',
      left: 4,
    });
    expect(pinAttempt({ userFails: 4, kioskFails: 4, kioskWindowAt: at(-5), now }).result).toBe(
      'locked',
    );
  });
  it('locks the device after 20 wrong tries in 15 minutes', () => {
    expect(
      pinAttempt({ userFails: 1, kioskFails: 19, kioskWindowAt: at(-10), now: at(0) }).result,
    ).toBe('kiosk_locked');
    expect(
      pinAttempt({ userFails: 1, kioskFails: 19, kioskWindowAt: at(-16), now: at(0) }),
    ).toMatchObject({ result: 'wrong_pin', kioskFails: 1 });
  });
});

describe('requests', () => {
  const base = { reason: 'موعد طبي', today: '2026-12-05' };
  it('checks days, hours and the swap colleague', () => {
    expect(
      requestProblem({ ...base, kind: 'leave', fromDay: '2026-12-06', toDay: '2026-12-08' }),
    ).toBeNull();
    expect(requestProblem({ ...base, kind: 'leave', fromDay: '2026-12-04' })).toBe('day');
    expect(
      requestProblem({ ...base, kind: 'leave', fromDay: '2026-12-08', toDay: '2026-12-06' }),
    ).toBe('range');
    expect(
      requestProblem({ ...base, kind: 'leave', fromDay: '2026-12-06', toDay: '2027-03-01' }),
    ).toBe('range');
    expect(
      requestProblem({
        ...base,
        kind: 'permission',
        fromDay: '2026-12-05',
        fromTime: '10:00',
        toTime: '09:00',
      }),
    ).toBe('time');
    expect(requestProblem({ ...base, kind: 'swap', fromDay: '2026-12-06' })).toBe('peer');
    expect(requestProblem({ ...base, kind: 'leave', fromDay: '2026-12-06', reason: 'لا' })).toBe(
      'reason',
    );
  });
  it('a swap goes to the colleague first', () => {
    expect(initialRequestStatus('swap')).toBe('pending_peer');
    expect(initialRequestStatus('leave')).toBe('pending');
  });
});

describe('map', () => {
  it('marks a check-in outside the boundary', () => {
    expect(outsideFence(0)).toBe(false);
    expect(outsideFence(35)).toBe(true);
    expect(outsideFence(null)).toBe(false);
  });
});
