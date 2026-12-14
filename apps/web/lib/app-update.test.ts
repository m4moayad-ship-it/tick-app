import { describe, expect, it, vi } from 'vitest';
import { markEditing, pageIsBusy, RELOAD_GUARD_MS, reloadOnce } from './app-update';

function memoryStore() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
}

describe('reloadOnce', () => {
  it('reloads the first time and not again inside the guard window', () => {
    const store = memoryStore();
    const reload = vi.fn();
    expect(reloadOnce(1_000, store, reload)).toBe(true);
    expect(reloadOnce(1_000 + RELOAD_GUARD_MS - 1, store, reload)).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(reloadOnce(1_000 + RELOAD_GUARD_MS, store, reload)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('still reloads once when storage is blocked', () => {
    const reload = vi.fn();
    const blocked = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    expect(reloadOnce(5, blocked, reload)).toBe(true);
    expect(reload).toHaveBeenCalledOnce();
  });
});

describe('pageIsBusy', () => {
  const doc = (busy: boolean) =>
    ({ querySelector: () => (busy ? {} : null) }) as unknown as Document;
  it('is busy while typing or while a data-busy element exists', () => {
    markEditing(false);
    expect(pageIsBusy(doc(false))).toBe(false);
    expect(pageIsBusy(doc(true))).toBe(true);
    markEditing(true);
    expect(pageIsBusy(doc(false))).toBe(true);
    markEditing(false);
  });
});
