/**
 * منشئ النماذج: حقول الخطوة والتحقق من قيمها.
 * مرآة app.form_def_valid و app.form_value_check في القاعدة؛ القاعدة هي الحَكَم.
 * نفس النموذج يخدم فحص حرارة في مطبخ أو تصريح عمل في محطة أو استلام موقع في مطار.
 */
export const FORM_FIELD_TYPES = [
  'text',
  'number',
  'select',
  'checklist',
  'photo',
  'signature',
  'datetime',
  'location',
  'qr',
  'timer',
] as const;
export type FormFieldType = (typeof FORM_FIELD_TYPES)[number];

export type Label = { ar: string } & Record<string, string>;
export interface Choice {
  id: string;
  label: Label;
}

export interface FormField {
  id: string;
  type: FormFieldType;
  label: Label;
  /** افتراضياً إلزامي */
  required?: boolean;
  /** number */
  unit?: string;
  min?: number;
  max?: number;
  /** select */
  options?: Choice[];
  /** checklist */
  items?: Choice[];
  /** qr: الرمز المتوقع (مثل رمز المعدة) */
  expected?: string;
  /** timer: أقل مدة بالثواني */
  seconds?: number;
}

export type FieldCheck =
  'ok' | 'out_of_range' | 'required' | 'invalid' | 'incomplete' | 'qr_mismatch' | 'timer_short';

const ID = /^[a-z][a-z0-9_]{0,30}$/;

/** هل تعريف النموذج صالح للحفظ؟ يرجع أول مشكلة أو null. */
export function formDefProblem(form: readonly FormField[]): string | null {
  if (form.length > 30) return 'too_many_fields';
  const ids = new Set<string>();
  for (const f of form) {
    if (!ID.test(f.id)) return 'bad_id';
    if (ids.has(f.id)) return 'duplicate_id';
    ids.add(f.id);
    if (!FORM_FIELD_TYPES.includes(f.type)) return 'bad_type';
    if (!f.label?.ar?.trim()) return 'label_required';
    if (f.type === 'select' && !f.options?.length) return 'options_required';
    if (f.type === 'checklist' && !f.items?.length) return 'items_required';
    if (f.type === 'timer' && !(f.seconds && f.seconds > 0)) return 'seconds_required';
    if (f.type === 'number' && f.min !== undefined && f.max !== undefined && f.min > f.max)
      return 'bad_range';
  }
  return null;
}

const isBlank = (v: unknown) =>
  v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
const validTime = (v: unknown) => typeof v === 'string' && !Number.isNaN(Date.parse(v));

/** قيمة حقل واحد؛ للصور والتوقيع القيمة معرّف صورة مسجّلة (تتحقق القاعدة من وجودها). */
export function checkFieldValue(field: FormField, value: unknown): FieldCheck {
  if (isBlank(value)) return field.required === false ? 'ok' : 'required';
  switch (field.type) {
    case 'text':
      return typeof value === 'string' && value.length <= 1000 ? 'ok' : 'invalid';
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return 'invalid';
      if (
        (field.min !== undefined && value < field.min) ||
        (field.max !== undefined && value > field.max)
      )
        return 'out_of_range';
      return 'ok';
    }
    case 'select':
      return typeof value === 'string' && (field.options ?? []).some((o) => o.id === value)
        ? 'ok'
        : 'invalid';
    case 'checklist': {
      if (!Array.isArray(value)) return 'invalid';
      const known = new Set((field.items ?? []).map((i) => i.id));
      if (value.some((v) => !known.has(v))) return 'invalid';
      return field.required !== false && value.length < known.size ? 'incomplete' : 'ok';
    }
    case 'photo':
    case 'signature':
      return typeof value === 'string' ? 'ok' : 'invalid';
    case 'datetime':
      return validTime(value) ? 'ok' : 'invalid';
    case 'location': {
      const v = value as { lat?: unknown; lng?: unknown };
      return typeof v?.lat === 'number' &&
        typeof v.lng === 'number' &&
        Math.abs(v.lat) <= 90 &&
        Math.abs(v.lng) <= 180
        ? 'ok'
        : 'invalid';
    }
    case 'qr':
      if (typeof value !== 'string' || value.length > 500) return 'invalid';
      return field.expected !== undefined && field.expected !== value ? 'qr_mismatch' : 'ok';
    case 'timer': {
      const v = value as { started_at?: unknown; ended_at?: unknown };
      if (!validTime(v?.started_at) || !validTime(v?.ended_at)) return 'invalid';
      const seconds =
        (Date.parse(v.ended_at as string) - Date.parse(v.started_at as string)) / 1000;
      return seconds < (field.seconds ?? 0) ? 'timer_short' : 'ok';
    }
  }
}

export interface FormResult {
  /** حقول تمنع الحفظ */
  errors: Record<string, Exclude<FieldCheck, 'ok' | 'out_of_range'>>;
  /** حقول مقبولة لكنها توقف المهمة حتى يراجعها المشرف */
  outOfRange: string[];
}

export function checkForm(
  form: readonly FormField[],
  values: Readonly<Record<string, unknown>>,
): FormResult {
  const result: FormResult = { errors: {}, outOfRange: [] };
  for (const f of form) {
    const c = checkFieldValue(f, values[f.id]);
    if (c === 'out_of_range') result.outOfRange.push(f.id);
    else if (c !== 'ok') result.errors[f.id] = c;
  }
  return result;
}
