import { describe, expect, it } from 'vitest';
import {
  LOCALES,
  LOCALE_META,
  MESSAGES,
  RAW_MESSAGES,
  WORKER_LOCALES,
  WORKER_NAMESPACES,
} from '../src/index.ts';

function keys(obj: unknown, prefix = ''): string[] {
  if (typeof obj !== 'object' || obj === null) return [prefix];
  return Object.entries(obj).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

function pick(obj: Record<string, unknown>, namespaces: readonly string[]) {
  return Object.fromEntries(namespaces.filter((n) => n in obj).map((n) => [n, obj[n]]));
}

/** المتغيرات داخل {…} في النص، لضمان أن الترجمة تستخدم نفس المتغيرات. */
/** أسماء المتغيرات في رسالة ICU، مع تجاهل نصوص فروع plural/select (مثل {day} في one {day}) */
function placeholders(text: string): string[] {
  const out = new Set<string>();
  const message = (i: number): number => {
    while (i < text.length && text[i] !== '}') i = text[i] === '{' ? argument(i + 1) : i + 1;
    return i;
  };
  const argument = (i: number): number => {
    const m = /^\s*(\w+)\s*/.exec(text.slice(i));
    if (!m) return i;
    out.add(m[1]!);
    i += m[0].length;
    if (text[i] !== ',') return text.indexOf('}', i) + 1;
    const typeEnd = text.indexOf(',', i + 1);
    const close = text.indexOf('}', i + 1);
    // {n, number} بلا فروع
    if (typeEnd === -1 || close < typeEnd) return close + 1;
    i = typeEnd + 1;
    while (i < text.length && text[i] !== '}') i = text[i] === '{' ? message(i + 1) + 1 : i + 1;
    return i + 1;
  };
  message(0);
  return [...out].sort();
}

function value(obj: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((o, p) => (o as Record<string, unknown>)?.[p], obj);
}

const reference = keys(MESSAGES.ar).sort();

describe('placeholder parser', () => {
  it('finds arguments and ignores plural/select branch text', () => {
    expect(
      placeholders(
        'Escalation {level}: {reason, select, blocked {blocked} other {late}} for {n, plural, one {# day} other {{n} days}} at {time}',
      ),
    ).toEqual(['level', 'n', 'reason', 'time']);
    expect(placeholders('{count, number} items')).toEqual(['count']);
  });
});

describe('translations', () => {
  it('English has exactly the same keys as Arabic', () => {
    expect(keys(RAW_MESSAGES.en).sort()).toEqual(reference);
  });

  it.each(WORKER_LOCALES)('%s translates every worker-facing key', (locale) => {
    const expected = keys(pick(MESSAGES.ar, WORKER_NAMESPACES)).sort();
    expect(
      keys(pick(RAW_MESSAGES[locale] as Record<string, unknown>, WORKER_NAMESPACES)).sort(),
    ).toEqual(expected);
  });

  it.each(WORKER_LOCALES)('%s has no keys that Arabic does not have', (locale) => {
    const extra = keys(RAW_MESSAGES[locale]).filter((k) => !reference.includes(k));
    expect(extra).toEqual([]);
  });

  it.each(LOCALES)(
    '%s resolves every key to a non-empty string with the same placeholders',
    (locale) => {
      const problems = reference.filter((k) => {
        const v = value(MESSAGES[locale], k);
        if (typeof v !== 'string' || v.trim() === '') return true;
        return placeholders(v).join() !== placeholders(value(MESSAGES.ar, k) as string).join();
      });
      expect(problems).toEqual([]);
    },
  );

  it('Arabic and Urdu are right-to-left, the rest left-to-right', () => {
    expect(LOCALES.filter((l) => LOCALE_META[l].dir === 'rtl')).toEqual(['ar', 'ur']);
  });

  it('formats numbers with Latin digits by default', () => {
    for (const locale of LOCALES) {
      const formatted = new Intl.NumberFormat(LOCALE_META[locale].intl).format(1250);
      expect(formatted).toMatch(/^[0-9.,\s٬  ]+$/);
    }
  });
});
