import { hexToRgb, type ResolvedColor } from './resolve.ts';

/** يدمج لوناً شفافاً فوق خلفية مصمتة ويرجع الناتج كـ hex مصمت. */
export function flatten(color: ResolvedColor, backdrop: ResolvedColor): string {
  if (backdrop.alpha !== 1) throw new Error('Backdrop must be opaque');
  if (color.alpha === 1) return color.hex;
  const top = hexToRgb(color.hex);
  const bottom = hexToRgb(backdrop.hex);
  const mix = (a: number, b: number) => Math.round(a * color.alpha + b * (1 - color.alpha));
  return (
    '#' +
    [mix(top.r, bottom.r), mix(top.g, bottom.g), mix(top.b, bottom.b)]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** نسبة التباين حسب WCAG 2.x. */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
