/**
 * أنماط الاهتزاز (البرومبت §10.3). تعمل في أندرويد فقط؛ في آيفون يتجاهلها المتصفح،
 * ولهذا كل نمط له مرادف بصري في المكوّن نفسه (DESIGN §6).
 */
const PATTERNS = {
  tap: [12],
  success: [20, 60, 30],
  warning: [40, 80, 40],
  error: [60, 60, 60, 60, 60],
} as const;

export type Haptic = keyof typeof PATTERNS;

export function haptic(kind: Haptic): void {
  if (typeof navigator === 'undefined' || !('vibrate' in navigator)) return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches && kind === 'tap') return;
  try {
    navigator.vibrate([...PATTERNS[kind]]);
  } catch {
    // بعض المتصفحات ترفض الاهتزاز بدون تفاعل
  }
}
