import tokens from '../tokens.json' with { type: 'json' };

export type ThemeName = 'light' | 'dark' | 'contrast';
export const THEMES: ThemeName[] = ['light', 'dark', 'contrast'];

export const STATUSES = [
  'new',
  'checking',
  'blocked',
  'ready',
  'in-progress',
  'pending-approval',
  'completed',
  'late',
  'cancelled',
] as const;
export type StatusToken = (typeof STATUSES)[number];

/** لون محلول: hex أساسي مع شفافية اختيارية (0..1). */
export interface ResolvedColor {
  hex: string;
  alpha: number;
}

type Palette = Record<string, Record<string, string>>;
const palette = tokens.palette as Palette;

const REF = /^\{([a-zA-Z]+)\.([a-zA-Z0-9]+)\}(?:\/(\d{1,3}))?$/;

export function resolveColor(ref: string): ResolvedColor {
  const match = REF.exec(ref);
  if (!match) throw new Error(`Invalid color reference: ${ref}`);
  const [, group, shade, alphaPct] = match as unknown as [string, string, string, string?];
  const hex = palette[group]?.[shade];
  if (!hex) throw new Error(`Unknown palette color: ${group}.${shade}`);
  const alpha = alphaPct === undefined ? 1 : Number(alphaPct) / 100;
  if (alpha <= 0 || alpha > 1) throw new Error(`Alpha out of range in ${ref}`);
  return { hex: hex.toUpperCase(), alpha };
}

export interface ResolvedTheme {
  semantic: Record<string, ResolvedColor>;
  status: Record<StatusToken, Record<'fg' | 'subtle' | 'badgeBg' | 'badgeFg', ResolvedColor>>;
}

export function resolveTheme(name: ThemeName): ResolvedTheme {
  const theme = tokens.themes[name];
  const semantic = Object.fromEntries(
    Object.entries(theme.semantic).map(([key, ref]) => [key, resolveColor(ref)]),
  );
  const status = Object.fromEntries(
    STATUSES.map((s) => {
      const entry = (theme.status as Record<string, Record<string, string>>)[s];
      if (!entry) throw new Error(`Theme ${name} is missing status ${s}`);
      return [
        s,
        {
          fg: resolveColor(entry.fg!),
          subtle: resolveColor(entry.subtle!),
          badgeBg: resolveColor(entry.badgeBg!),
          badgeFg: resolveColor(entry.badgeFg!),
        },
      ];
    }),
  ) as ResolvedTheme['status'];
  return { semantic, status };
}

export function toCss({ hex, alpha }: ResolvedColor): string {
  if (alpha === 1) return hex;
  const { r, g, b } = hexToRgb(hex);
  return `rgb(${r} ${g} ${b} / ${alpha})`;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const value = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(value)) throw new Error(`Invalid hex: ${hex}`);
  return {
    r: parseInt(value.slice(0, 2), 16),
    g: parseInt(value.slice(2, 4), 16),
    b: parseInt(value.slice(4, 6), 16),
  };
}

export { tokens };
