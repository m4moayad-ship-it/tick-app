import { describe, expect, it } from 'vitest';
import {
  attendanceMethodOn,
  attendanceMethodsValid,
  canConfirmReturn,
  nextStaffStatuses,
  parseQrPayload,
  qrPayload,
} from '../src/field';

const TOKEN = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';

describe('attendance methods', () => {
  it('keeps at least one method on', () => {
    expect(attendanceMethodsValid({ location: false, qr: 'off', kiosk: false })).toBe(false);
    expect(attendanceMethodsValid({ location: false, qr: 'only', kiosk: false })).toBe(true);
    expect(attendanceMethodsValid({ location: true, qr: 'off', kiosk: false })).toBe(true);
  });
  it('defaults to location and kiosk, QR off', () => {
    expect(attendanceMethodOn(null, 'location')).toBe(true);
    expect(attendanceMethodOn(undefined, 'kiosk')).toBe(true);
    expect(attendanceMethodOn({}, 'qr')).toBe(false);
    expect(attendanceMethodOn({ qr: 'with_location' }, 'qr')).toBe(true);
    expect(attendanceMethodOn({ location: false }, 'location')).toBe(false);
  });
});

describe('QR payloads', () => {
  it('round-trips attendance and return codes', () => {
    expect(parseQrPayload(qrPayload('attendance', TOKEN))).toEqual({
      kind: 'attendance',
      token: TOKEN,
    });
    expect(parseQrPayload(` ${qrPayload('return', TOKEN)}\n`)).toEqual({
      kind: 'return',
      token: TOKEN,
    });
  });
  it('ignores anything that is not a Tick code', () => {
    expect(parseQrPayload('https://example.com')).toBeNull();
    expect(parseQrPayload('tick-a:short')).toBeNull();
    expect(parseQrPayload(`tick-x:${TOKEN}`)).toBeNull();
  });
});

describe('break switch', () => {
  it('hides the break button when the company turns breaks off', () => {
    const on = { attendanceOn: true, checkedIn: true };
    expect(nextStaffStatuses('on_duty', on)).toEqual(['break', 'off_site']);
    expect(nextStaffStatuses('on_duty', { ...on, breakEnabled: false })).toEqual(['off_site']);
    // من كان في استراحة يقدر يرجع حتى لو أُطفئت
    expect(nextStaffStatuses('break', { ...on, breakEnabled: false })).toEqual(['back']);
  });
});

describe('who confirms a return from break', () => {
  const base = {
    mode: 'peer' as const,
    method: 'tap' as const,
    by: 'tap' as const,
    self: false,
    manager: false,
    sameSite: true,
    confirmerState: 'on_duty' as const,
  };
  it('an on-duty colleague at the site, by the chosen method', () => {
    expect(canConfirmReturn(base)).toBe(true);
    expect(canConfirmReturn({ ...base, by: 'scan' })).toBe(false);
    expect(canConfirmReturn({ ...base, confirmerState: 'break' })).toBe(false);
    expect(canConfirmReturn({ ...base, sameSite: false })).toBe(false);
  });
  it('only supervisors in supervisor mode, and they may always tap', () => {
    expect(canConfirmReturn({ ...base, mode: 'supervisor' })).toBe(false);
    expect(canConfirmReturn({ ...base, mode: 'supervisor', method: 'scan', manager: true })).toBe(
      true,
    );
  });
  it('never yourself', () => {
    expect(canConfirmReturn({ ...base, self: true, manager: true })).toBe(false);
  });
});
