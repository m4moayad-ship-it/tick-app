import resolved from '@tick/design-tokens/tokens.json';

/** ألوان تحتاج قيمة حرفية خارج CSS (ملف manifest ولون شريط المتصفح)، تُقرأ من الرموز. */
export const brandColors = {
  primary: resolved.themes.light.semantic.primary.hex,
  lightBg: resolved.themes.light.semantic.bg.hex,
  darkBg: resolved.themes.dark.semantic.bg.hex,
};
