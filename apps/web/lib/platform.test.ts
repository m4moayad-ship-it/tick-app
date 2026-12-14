import { describe, expect, it } from 'vitest';
import { securityWarnings } from './platform';

const f = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: String(i), name: null, created_at: '' }));

describe('securityWarnings', () => {
  it('warns about missing codes and a single device', () => {
    expect(securityWarnings({ factors: f(1), codes_left: 0, codes_created_at: null })).toEqual([
      { kind: 'noCodes' },
      { kind: 'oneDevice' },
    ]);
  });
  it('warns when two or fewer codes are left', () => {
    expect(securityWarnings({ factors: f(2), codes_left: 2, codes_created_at: 'x' })).toEqual([
      { kind: 'fewCodes', count: 2 },
    ]);
    expect(securityWarnings({ factors: f(2), codes_left: 3, codes_created_at: 'x' })).toEqual([]);
  });
});
