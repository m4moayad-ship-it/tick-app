/**
 * الوحدات، سلسلة المراحل اليومية، ضغط الصور، ومدة الاحتفاظ.
 * مرآة دوال القاعدة: app.module_keys، app.chain_stage_state، public.chain_today، app.retention_days.
 */

// ── الوحدات ────────────────────────────────────────────────────────────────────
export const MODULE_KEYS = [
  'inventory',
  'readiness',
  'readings',
  'attendance',
  'shifts',
  'chat',
  'assets',
  'scheduling',
] as const;
export type ModuleKey = (typeof MODULE_KEYS)[number];
export type Modules = Record<ModuleKey, boolean>;

/** الوحدة غير المذكورة تُعدّ مفعّلة (نفس app.module_enabled). */
export function moduleOn(
  modules: Partial<Record<string, unknown>> | null | undefined,
  key: ModuleKey,
) {
  return modules?.[key] !== false;
}

export function normalizeModules(
  modules: Partial<Record<string, unknown>> | null | undefined,
): Modules {
  return Object.fromEntries(MODULE_KEYS.map((k) => [k, moduleOn(modules, k)])) as Modules;
}

/** نفس فحص app.modules_valid: مفاتيح معروفة وقيم نعم/لا فقط. */
export function modulesValid(value: unknown): value is Partial<Modules> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.entries(value).every(
      ([k, v]) => (MODULE_KEYS as readonly string[]).includes(k) && typeof v === 'boolean',
    )
  );
}

// ── سلسلة المراحل اليومية ──────────────────────────────────────────────────────
export type ChainStageState =
  'none' | 'done' | 'blocked' | 'late' | 'active' | 'waiting' | 'pending';

export interface ChainStageCounts {
  total: number;
  done: number;
  active: number;
  blocked: number;
  late: number;
}

export const CHAIN_RULES = { stagesMin: 2, stagesMax: 12, nameMax: 80 } as const;

/** مرآة app.chain_stage_state: الأولوية منجزة ← متوقفة ← متأخرة ← جارية ← تنتظر ← لم تبدأ. */
export function chainStageState(c: ChainStageCounts, prevOpen: boolean): ChainStageState {
  if (c.total === 0) return 'none';
  if (c.done >= c.total) return 'done';
  if (c.blocked > 0) return 'blocked';
  if (c.late > 0) return 'late';
  if (c.active > 0 || c.done > 0) return 'active';
  if (prevOpen) return 'waiting';
  return 'pending';
}

/** حالة كل مرحلة بالترتيب، وأين وصلت السلسلة (أول مرحلة لم تكتمل، أو null إن اكتملت). */
export function chainProgress(stages: ChainStageCounts[]): {
  states: ChainStageState[];
  reached: number | null;
} {
  let prevOpen = false;
  let reached: number | null = null;
  const states = stages.map((s, i) => {
    const state = chainStageState(s, prevOpen);
    if (state !== 'done' && state !== 'none') {
      if (reached === null) reached = i;
      prevOpen = true;
    }
    return state;
  });
  return { states, reached };
}

/** نفس فحوص public.chain_save قبل الإرسال. */
export function chainProblem(name: string, templateIds: string[]): 'name' | 'stages' | null {
  const n = name.trim();
  if (n.length < 1 || n.length > CHAIN_RULES.nameMax) return 'name';
  if (
    templateIds.length < CHAIN_RULES.stagesMin ||
    templateIds.length > CHAIN_RULES.stagesMax ||
    new Set(templateIds).size !== templateIds.length
  )
    return 'stages';
  return null;
}

// ── ضغط الصور قبل الرفع (حماية السعة المجانية) ─────────────────────────────────
export type ImagePurpose = 'photo' | 'selfie' | 'item' | 'logo';
export const IMAGE_RULES: Record<ImagePurpose, { maxEdge: number; quality: number }> = {
  // صور التنفيذ والمحادثات: واضحة للمراجعة، بعشرات إلى مئات الكيلوبايتات
  photo: { maxEdge: 1280, quality: 0.72 },
  selfie: { maxEdge: 720, quality: 0.7 },
  item: { maxEdge: 800, quality: 0.75 },
  logo: { maxEdge: 512, quality: 0.85 },
};

/** أبعاد الصورة بعد التصغير مع الحفاظ على النسبة (لا تكبير أبداً). */
export function fitWithin(
  width: number,
  height: number,
  maxEdge: number,
): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: 0, height: 0 };
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

// ── مدة الاحتفاظ ────────────────────────────────────────────────────────
export const RETENTION_DEFAULTS = { selfieDays: 90, voiceDays: 30 } as const;
export const RETENTION_RULES = { minDays: 7, maxDays: 3650 } as const;

export function retentionValid(days: number): boolean {
  return (
    Number.isInteger(days) && days >= RETENTION_RULES.minDays && days <= RETENTION_RULES.maxDays
  );
}
