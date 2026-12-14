/**
 * الحقول المخصصة (المستوى 2): التحقق من القيم مقابل تعريفاتها.
 * مرآة الدالة app.custom_values_errors في قاعدة البيانات — نفس القواعد، والقاعدة هي الحَكَم.
 */
export type CustomFieldType = 'text' | 'number' | 'date' | 'select';
export type CustomFieldEntity = 'item' | 'asset' | 'person' | 'task' | 'site';

export interface CustomFieldDef {
  key: string;
  type: CustomFieldType;
  options?: readonly string[];
}

export const CUSTOM_TEXT_MAX = 500;

function isRealDate(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

export function isValidCustomValue(def: CustomFieldDef, value: unknown): boolean {
  if (value === null || value === undefined) return true;
  switch (def.type) {
    case 'text':
      return typeof value === 'string' && value.length <= CUSTOM_TEXT_MAX;
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'date':
      return typeof value === 'string' && isRealDate(value);
    case 'select':
      return typeof value === 'string' && (def.options ?? []).includes(value);
  }
}

/** مفاتيح الحقول غير الصالحة؛ مصفوفة فارغة تعني أن كل القيم سليمة. */
export function customValuesErrors(
  defs: readonly CustomFieldDef[],
  values: Record<string, unknown>,
): string[] {
  return Object.entries(values).flatMap(([key, value]) => {
    const def = defs.find((d) => d.key === key);
    return def && isValidCustomValue(def, value) ? [] : [key];
  });
}
