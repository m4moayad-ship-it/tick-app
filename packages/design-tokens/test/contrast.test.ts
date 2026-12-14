import { describe, expect, it } from 'vitest';
import { contrastRatio, flatten } from '../src/contrast.ts';
import { STATUSES, THEMES, resolveTheme } from '../src/resolve.ts';

/** WCAG 2.2 AA: نص عادي 4.5، عناصر الواجهة والحدود وحلقة التركيز 3. */
const TEXT = 4.5;
const UI = 3;

describe.each(THEMES)('theme %s meets WCAG AA', (name) => {
  const { semantic, status } = resolveTheme(name);
  const surface = semantic['surface']!;
  const bg = semantic['bg']!;
  const on = (fg: string, back = surface) => contrastRatio(flatten(semantic[fg]!, back), back.hex);

  it.each(['text', 'text-secondary', 'text-tertiary', 'primary', 'accent-text'])(
    '%s on surface and bg',
    (key) => {
      expect(on(key)).toBeGreaterThanOrEqual(TEXT);
      expect(contrastRatio(semantic[key]!.hex, bg.hex)).toBeGreaterThanOrEqual(TEXT);
    },
  );

  it('on-primary on primary', () => {
    expect(
      contrastRatio(semantic['on-primary']!.hex, semantic['primary']!.hex),
    ).toBeGreaterThanOrEqual(TEXT);
  });

  it('focus ring and input border are visible', () => {
    expect(on('focus-ring')).toBeGreaterThanOrEqual(UI);
    expect(contrastRatio(semantic['focus-ring']!.hex, bg.hex)).toBeGreaterThanOrEqual(UI);
    expect(on('border-input')).toBeGreaterThanOrEqual(UI);
  });

  it('logo mark on logo square', () => {
    expect(
      contrastRatio(semantic['brand-mark']!.hex, semantic['brand-bg']!.hex),
    ).toBeGreaterThanOrEqual(TEXT);
  });

  it('offline banner text', () => {
    const banner = flatten(semantic['offline-bg']!, surface);
    expect(contrastRatio(semantic['offline-text']!.hex, banner)).toBeGreaterThanOrEqual(TEXT);
  });

  it.each(STATUSES)('status %s: text on surface, on its subtle bg, and badge', (s) => {
    const st = status[s];
    expect(contrastRatio(st.fg.hex, surface.hex)).toBeGreaterThanOrEqual(TEXT);
    expect(contrastRatio(st.fg.hex, flatten(st.subtle, surface))).toBeGreaterThanOrEqual(TEXT);
    expect(contrastRatio(st.badgeFg.hex, flatten(st.badgeBg, surface))).toBeGreaterThanOrEqual(
      TEXT,
    );
  });
});

describe('contrast helpers', () => {
  it('black on white is 21:1', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
  });

  it('flattens alpha over a backdrop', () => {
    expect(flatten({ hex: '#FFFFFF', alpha: 0.5 }, { hex: '#000000', alpha: 1 })).toBe('#808080');
  });
});
