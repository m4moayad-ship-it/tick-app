import { describe, expect, it } from 'vitest';
import { canApprove, isLastLevel, roleForLevel } from '../src/approvals.ts';
import { checkFieldValue, checkForm, formDefProblem, type FormField } from '../src/forms.ts';
import { dhash, hammingDistance, isDuplicateHash } from '../src/photo-hash.ts';

const label = (ar: string) => ({ ar });

describe('form definitions', () => {
  it('accepts a valid form', () => {
    expect(
      formDefProblem([{ id: 'temp', type: 'number', label: label('الحرارة'), min: 0, max: 5 }]),
    ).toBeNull();
  });
  it('rejects duplicates, missing labels, empty choices and inverted ranges', () => {
    expect(
      formDefProblem([
        { id: 'a', type: 'text', label: label('أ') },
        { id: 'a', type: 'text', label: label('ب') },
      ]),
    ).toBe('duplicate_id');
    expect(formDefProblem([{ id: 'a', type: 'text', label: label(' ') }])).toBe('label_required');
    expect(formDefProblem([{ id: 'a', type: 'select', label: label('أ'), options: [] }])).toBe(
      'options_required',
    );
    expect(formDefProblem([{ id: 'a', type: 'number', label: label('أ'), min: 9, max: 1 }])).toBe(
      'bad_range',
    );
    expect(formDefProblem([{ id: 'A', type: 'text', label: label('أ') }])).toBe('bad_id');
  });
});

describe('form values', () => {
  const temp: FormField = { id: 'temp', type: 'number', label: label('الحرارة'), min: 0, max: 5 };
  const list: FormField = {
    id: 'list',
    type: 'checklist',
    label: label('قائمة'),
    items: [
      { id: 'gas', label: label('غاز') },
      { id: 'door', label: label('باب') },
    ],
  };
  const timer: FormField = { id: 't', type: 'timer', label: label('انتظار'), seconds: 60 };

  it('flags numbers outside the allowed range without rejecting them', () => {
    expect(checkFieldValue(temp, 9)).toBe('out_of_range');
    expect(checkFieldValue(temp, '3')).toBe('invalid');
    expect(checkForm([temp], { temp: 9 })).toEqual({ errors: {}, outOfRange: ['temp'] });
  });
  it('requires every checklist item when the field is required', () => {
    expect(checkFieldValue(list, ['gas'])).toBe('incomplete');
    expect(checkFieldValue({ ...list, required: false }, ['gas'])).toBe('ok');
    expect(checkFieldValue(list, ['gas', 'x'])).toBe('invalid');
  });
  it('treats empty values as missing unless optional', () => {
    expect(checkFieldValue(temp, '')).toBe('required');
    expect(checkFieldValue({ ...temp, required: false }, null)).toBe('ok');
  });
  it('checks QR codes and timers', () => {
    expect(
      checkFieldValue({ id: 'q', type: 'qr', label: label('رمز'), expected: 'EQ-101' }, 'EQ-102'),
    ).toBe('qr_mismatch');
    expect(
      checkFieldValue(timer, {
        started_at: '2026-11-14T10:00:00Z',
        ended_at: '2026-11-14T10:00:30Z',
      }),
    ).toBe('timer_short');
    expect(
      checkFieldValue(timer, {
        started_at: '2026-11-14T10:00:00Z',
        ended_at: '2026-11-14T10:01:00Z',
      }),
    ).toBe('ok');
  });
});

describe('approval chains', () => {
  const chain = ['super', 'manager'];
  const supervisor = { userId: 'u-s', roleId: 'super', isOwner: false, canApprove: true };
  const manager = { userId: 'u-m', roleId: 'manager', isOwner: false, canApprove: true };
  const owner = { userId: 'u-o', roleId: 'owner', isOwner: true, canApprove: true };

  it('asks each level for its own role', () => {
    expect(roleForLevel({ chain, level: 1, assigneeId: 'w' })).toBe('super');
    expect(canApprove({ chain, level: 1, assigneeId: 'w' }, manager)).toBe(false);
    expect(canApprove({ chain, level: 2, assigneeId: 'w' }, manager)).toBe(true);
    expect(isLastLevel({ chain, level: 2, assigneeId: 'w' })).toBe(true);
  });
  it('lets the owner approve any level, and nobody approve their own task', () => {
    expect(canApprove({ chain, level: 1, assigneeId: 'w' }, owner)).toBe(true);
    expect(canApprove({ chain: [], level: 1, assigneeId: 'u-s' }, supervisor)).toBe(false);
  });
});

describe('photo hash', () => {
  const ramp = Array.from({ length: 72 }, (_, i) => (i % 9) * 20);
  it('hashes a 9×8 image to 16 hex characters', () => {
    expect(dhash(ramp)).toBe('0000000000000000');
    expect(dhash(ramp.map((v) => 255 - v))).toBe('ffffffffffffffff');
  });
  it('measures similarity in bits', () => {
    expect(hammingDistance('f0f0f0f0f0f0f0f0', 'f0f0f0f0f0f0f0f1')).toBe(1);
    expect(isDuplicateHash('f0f0f0f0f0f0f0f0', 'f0f0f0f0f0f0f0f1')).toBe(true);
    expect(isDuplicateHash('0000000000000000', 'ffffffffffffffff')).toBe(false);
  });
});
