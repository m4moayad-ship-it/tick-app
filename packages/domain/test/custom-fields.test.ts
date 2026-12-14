import { describe, expect, it } from 'vitest';
import {
  customValuesErrors,
  isValidCustomValue,
  type CustomFieldDef,
} from '../src/custom-fields.ts';

const defs: CustomFieldDef[] = [
  { key: 'permit_no', type: 'text' },
  { key: 'shoe_size', type: 'number' },
  { key: 'permit_expiry', type: 'date' },
  { key: 'shift', type: 'select', options: ['morning', 'night'] },
];

describe('custom field values', () => {
  it('accepts values matching their definitions', () => {
    expect(
      customValuesErrors(defs, {
        permit_no: 'A-12',
        shoe_size: 42,
        permit_expiry: '2027-01-31',
        shift: 'night',
      }),
    ).toEqual([]);
  });

  it('allows a field to be left empty', () => {
    expect(customValuesErrors(defs, { permit_no: null, shift: null })).toEqual([]);
  });

  it('rejects unknown fields', () => {
    expect(customValuesErrors(defs, { salary: 9000 })).toEqual(['salary']);
  });

  it('rejects the wrong type', () => {
    expect(customValuesErrors(defs, { shoe_size: '42', permit_no: 7 }).sort()).toEqual([
      'permit_no',
      'shoe_size',
    ]);
  });

  it('rejects impossible dates and other formats', () => {
    const date = defs[2]!;
    expect(isValidCustomValue(date, '2026-02-30')).toBe(false);
    expect(isValidCustomValue(date, '31/01/2027')).toBe(false);
    expect(isValidCustomValue(date, '2028-02-29')).toBe(true);
  });

  it('only accepts listed choices', () => {
    expect(isValidCustomValue(defs[3]!, 'evening')).toBe(false);
  });

  it('caps text length', () => {
    expect(isValidCustomValue(defs[0]!, 'x'.repeat(501))).toBe(false);
  });

  it('rejects non-finite numbers', () => {
    expect(isValidCustomValue(defs[1]!, Number.NaN)).toBe(false);
  });
});
