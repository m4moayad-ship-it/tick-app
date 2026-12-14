/**
 * تقييم الجاهزية (البرومبت §8، أنواع المتطلبات).
 * دالة نقية: نفس المدخلات = نفس النتيجة. نفس القواعد في app.evaluate_task
 * (supabase/migrations/20261115100000_readiness.sql) مع الحجز الذري، وهذا الملف هو المرجع والاختبار.
 */

export type RequirementKind =
  | 'material'
  | 'asset'
  | 'condition_photo'
  | 'person_qualification'
  | 'permit'
  | 'site_check'
  | 'predecessor';

/** مجموعات العرض في شاشة الجاهزية. */
export type RequirementGroup = 'materials' | 'tools' | 'cleanliness' | 'person' | 'site';

export const GROUP_OF: Record<RequirementKind, RequirementGroup> = {
  material: 'materials',
  asset: 'tools',
  condition_photo: 'cleanliness',
  person_qualification: 'person',
  permit: 'site',
  site_check: 'site',
  predecessor: 'site',
};

interface Base {
  id: string;
  kind: RequirementKind;
}

export interface MaterialRequirement extends Base {
  kind: 'material';
  itemId: string;
  required: number;
  available: number;
  unit: string;
}

export interface AssetRequirement extends Base {
  kind: 'asset';
  assetId: string;
  /** unavailable = لا توجد معدة من النوع في الموقع */
  condition: 'ok' | 'broken' | 'in_use' | 'unavailable';
  calibrationDueAt?: string;
}

export interface PhotoRequirement extends Base {
  kind: 'condition_photo';
  photo: 'missing' | 'submitted' | 'verified';
}

export interface QualificationRequirement extends Base {
  kind: 'person_qualification';
  documentType: string;
  expiresAt: string | null;
}

export interface PermitRequirement extends Base {
  kind: 'permit';
  permitType: string;
  expiresAt: string | null;
}

export interface SiteCheckRequirement extends Base {
  kind: 'site_check';
  confirmed: boolean;
}

export interface PredecessorRequirement extends Base {
  kind: 'predecessor';
  taskId: string;
  completed: boolean;
}

export type Requirement =
  | MaterialRequirement
  | AssetRequirement
  | PhotoRequirement
  | QualificationRequirement
  | PermitRequirement
  | SiteCheckRequirement
  | PredecessorRequirement;

/** met = متوفر (جاهزة)، missing = ناقص (متوقفة)، pending = بانتظار تأكيد (قيد الفحص). */
export type ItemState = 'met' | 'missing' | 'pending';

export type ItemReason =
  | 'ok'
  | 'shortage'
  | 'broken'
  | 'in_use'
  | 'unavailable'
  | 'assignee_pending'
  | 'calibration_expired'
  | 'photo_required'
  | 'photo_submitted'
  | 'document_missing'
  | 'document_expired'
  | 'permit_missing'
  | 'permit_expired'
  | 'check_required'
  | 'waiting_predecessor';

export interface EvaluatedItem {
  requirement: Requirement;
  group: RequirementGroup;
  state: ItemState;
  reason: ItemReason;
  /** للمواد: الكمية الناقصة بنفس الوحدة. */
  shortage?: number;
}

export type ReadinessOutcome = 'ready' | 'blocked' | 'checking';

export interface ReadinessResult {
  items: EvaluatedItem[];
  met: number;
  total: number;
  outcome: ReadinessOutcome;
}

const expired = (iso: string | null | undefined, now: Date) =>
  iso != null && new Date(iso).getTime() <= now.getTime();

export function evaluateRequirement(
  req: Requirement,
  now: Date,
): Omit<EvaluatedItem, 'requirement' | 'group'> {
  switch (req.kind) {
    case 'material': {
      const shortage = Math.max(0, roundQty(req.required - req.available));
      return shortage > 0
        ? { state: 'missing', reason: 'shortage', shortage }
        : { state: 'met', reason: 'ok' };
    }
    case 'asset':
      if (req.condition === 'broken') return { state: 'missing', reason: 'broken' };
      if (req.condition === 'in_use') return { state: 'missing', reason: 'in_use' };
      if (req.condition === 'unavailable') return { state: 'missing', reason: 'unavailable' };
      if (expired(req.calibrationDueAt, now))
        return { state: 'missing', reason: 'calibration_expired' };
      return { state: 'met', reason: 'ok' };
    case 'condition_photo':
      if (req.photo === 'missing') return { state: 'pending', reason: 'photo_required' };
      return { state: 'met', reason: req.photo === 'submitted' ? 'photo_submitted' : 'ok' };
    case 'person_qualification':
      if (req.expiresAt === null) return { state: 'missing', reason: 'document_missing' };
      if (expired(req.expiresAt, now)) return { state: 'missing', reason: 'document_expired' };
      return { state: 'met', reason: 'ok' };
    case 'permit':
      if (req.expiresAt === null) return { state: 'missing', reason: 'permit_missing' };
      if (expired(req.expiresAt, now)) return { state: 'missing', reason: 'permit_expired' };
      return { state: 'met', reason: 'ok' };
    case 'site_check':
      return req.confirmed
        ? { state: 'met', reason: 'ok' }
        : { state: 'pending', reason: 'check_required' };
    case 'predecessor':
      return req.completed
        ? { state: 'met', reason: 'ok' }
        : { state: 'pending', reason: 'waiting_predecessor' };
  }
}

/**
 * الناتج: "جاهزة" فقط إذا اكتمل كل شيء. أي بند ناقص = "متوقفة".
 * بدون نواقص لكن فيه بنود بانتظار تأكيد (صورة نظافة، فحص موقع) = "قيد الفحص".
 */
export function evaluateReadiness(
  requirements: readonly Requirement[],
  now: Date,
): ReadinessResult {
  const items = requirements.map((requirement) => ({
    requirement,
    group: GROUP_OF[requirement.kind],
    ...evaluateRequirement(requirement, now),
  }));
  const met = items.filter((i) => i.state === 'met').length;
  const outcome: ReadinessOutcome = items.some((i) => i.state === 'missing')
    ? 'blocked'
    : items.some((i) => i.state === 'pending')
      ? 'checking'
      : 'ready';
  return { items, met, total: items.length, outcome };
}

/** يقرّب الكميات لثلاث خانات لتجنب أخطاء الفاصلة العائمة (0.1 + 0.2). */
export function roundQty(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** الكمية المطلوبة = الكمية لكل وحدة × حجم المهمة. */
export function scaleQuantity(perUnit: number, taskSize: number): number {
  if (perUnit < 0 || taskSize < 0) throw new RangeError('Quantities cannot be negative');
  return roundQty(perUnit * taskSize);
}
