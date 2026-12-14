/**
 * يولّد من tokens.json:
 *  - dist/theme.css: متغيرات CSS للأوضاع الثلاثة + كتلة @theme لـ Tailwind v4
 *    تمسح ألوان Tailwind الافتراضية بالكامل، فلا يتاح في الكود إلا ألوان النظام.
 *  - dist/tokens.json: نسخة محلولة (hex) للاستخدام في JS والاختبارات.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { STATUSES, THEMES, resolveTheme, toCss, tokens, type ThemeName } from '../src/resolve.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
mkdirSync(dist, { recursive: true });

const px = (n: number) => `${n / 16}rem`;
const ms = (n: number) => `${n}ms`;

function themeVars(name: ThemeName): string[] {
  const theme = resolveTheme(name);
  const lines: string[] = [];
  for (const [key, color] of Object.entries(theme.semantic)) {
    lines.push(`  --tk-${key}: ${toCss(color)};`);
  }
  for (const s of STATUSES) {
    const st = theme.status[s];
    lines.push(`  --tk-status-${s}: ${toCss(st.fg)};`);
    lines.push(`  --tk-status-${s}-subtle: ${toCss(st.subtle)};`);
    lines.push(`  --tk-badge-${s}-bg: ${toCss(st.badgeBg)};`);
    lines.push(`  --tk-badge-${s}-fg: ${toCss(st.badgeFg)};`);
  }
  return lines;
}

const semanticKeys = Object.keys(tokens.themes.light.semantic);
const { typography, radius, shadow, motion, touch, breakpoint, layout, icon } = tokens;

const fieldSizes = Object.entries(typography.fontSize).map(
  ([k, v]) => `  --tk-fs-${k}: ${px(v.field)};\n  --tk-lh-${k}: ${v.lineHeight};`,
);
const consoleSizes = Object.entries(typography.fontSize).map(
  ([k, v]) => `  --tk-fs-${k}: ${px(v.console)};`,
);

const css = `/* ملف مولّد من packages/design-tokens/tokens.json — لا تعدّله يدوياً. */

/* ── الوضع الفاتح (افتراضي) ── */
:root {
${themeVars('light').join('\n')}
  color-scheme: light;
}

/* ── الداكن حسب النظام، ما لم يختر المستخدم وضعاً ── */
@media (prefers-color-scheme: dark) {
  :root:not([data-theme]) {
${themeVars('dark')
  .map((l) => '  ' + l)
  .join('\n')}
    color-scheme: dark;
  }
}

/* ── الداكن باختيار المستخدم ── */
:root[data-theme='dark'] {
${themeVars('dark').join('\n')}
  color-scheme: dark;
}

/* ── التباين العالي (يغلب على الفاتح والداكن) ── */
:root[data-contrast='high'] {
${themeVars('contrast').join('\n')}
  color-scheme: light;
  --tk-weight-shift: 100;
}

/* ── الخط: الميدان افتراضي، واللوحة داخل [data-surface=console] ── */
:root {
${fieldSizes.join('\n')}
  --tk-font-scale: 1;
  --tk-weight-shift: 0;
}
[data-surface='console'] {
${consoleSizes.join('\n')}
}
/* معاينة الجوال داخل اللوحة (منشئ القوالب) ترجع لمقاسات الميدان */
[data-surface='field'] {
${fieldSizes.join('\n')}
}
${typography.fontScale
  .map((s) => `:root[data-font-scale='${s}'] { --tk-font-scale: ${s}; }`)
  .join('\n')}
html {
  font-size: calc(100% * var(--tk-font-scale));
}

/* ── احترام تقليل الحركة ── */
@media (prefers-reduced-motion: reduce) {
  :root {
    --tk-motion-scale: 0;
  }
}

/* ── Tailwind v4: النظام فقط، بدون الألوان والأحجام الافتراضية ── */
@theme inline {
  --color-*: initial;
  --color-transparent: transparent;
  --color-current: currentColor;
${semanticKeys.map((k) => `  --color-${k}: var(--tk-${k});`).join('\n')}
${STATUSES.map(
  (s) =>
    `  --color-status-${s}: var(--tk-status-${s});\n  --color-status-${s}-subtle: var(--tk-status-${s}-subtle);\n  --color-badge-${s}-bg: var(--tk-badge-${s}-bg);\n  --color-badge-${s}-fg: var(--tk-badge-${s}-fg);`,
).join('\n')}

  --text-*: initial;
${Object.keys(typography.fontSize)
  .map((k) => `  --text-${k}: var(--tk-fs-${k});\n  --text-${k}--line-height: var(--tk-lh-${k});`)
  .join('\n')}

  --font-*: initial;
${Object.entries(typography.fontFamily)
  .map(([k, v]) => `  --font-${k}: ${v};`)
  .join('\n')}

  --spacing: ${px(tokens.spacing.base)};

  --radius-*: initial;
${Object.entries(radius)
  .map(([k, v]) => `  --radius-${k}: ${v === 9999 ? '9999px' : px(v)};`)
  .join('\n')}

  --shadow-*: initial;
${Object.entries(shadow)
  .map(([k, v]) => `  --shadow-${k}: ${v};`)
  .join('\n')}

  --breakpoint-*: initial;
${Object.entries(breakpoint)
  .map(([k, v]) => `  --breakpoint-${k}: ${px(v)};`)
  .join('\n')}

  --container-content: ${px(layout.maxWidth)};
${Object.entries(touch)
  .map(([k, v]) => `  --spacing-touch-${k}: ${px(v)};`)
  .join('\n')}
${Object.entries(icon)
  .map(([k, v]) => `  --spacing-icon-${k}: ${px(v)};`)
  .join('\n')}

${Object.entries(motion.duration)
  .map(([k, v]) => `  --duration-${k}: calc(${ms(v)} * var(--tk-motion-scale, 1));`)
  .join('\n')}
${Object.entries(motion.easing)
  .map(([k, v]) => `  --ease-${k}: ${v};`)
  .join('\n')}
}
`;

writeFileSync(join(dist, 'theme.css'), css);

const resolved = {
  themes: Object.fromEntries(THEMES.map((t) => [t, resolveTheme(t)])),
  typography,
  radius,
  motion,
  touch,
  breakpoint,
  layout,
  icon,
  spacing: tokens.spacing,
};
writeFileSync(join(dist, 'tokens.json'), JSON.stringify(resolved, null, 2));

console.log('design-tokens: dist/theme.css + dist/tokens.json');
