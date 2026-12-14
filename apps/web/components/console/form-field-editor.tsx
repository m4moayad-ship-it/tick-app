'use client';

import { FORM_FIELD_TYPES, type FormField, type FormFieldType } from '@tick/domain';
import {
  Calendar,
  Camera,
  ChevronDown,
  ChevronUp,
  Hash,
  ListChecks,
  ListTodo,
  MapPin,
  PenLine,
  QrCode,
  Timer,
  Trash2,
  Type,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button, IconButton } from '@/components/ui/button';
import { Field, Switch, TextArea, TextInput } from '@/components/ui/forms';

export const FIELD_ICON: Record<FormFieldType, LucideIcon> = {
  text: Type,
  number: Hash,
  select: ListTodo,
  checklist: ListChecks,
  photo: Camera,
  signature: PenLine,
  datetime: Calendar,
  location: MapPin,
  qr: QrCode,
  timer: Timer,
};

/** سطر "عربي، English" ← خيارات بمعرّفات ثابتة */
function toChoices(lines: string) {
  return lines
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l, i) => {
      const [ar, en] = l.split('|').map((x) => x.trim());
      return { id: `o${i + 1}`, label: { ar: ar!, ...(en ? { en } : {}) } };
    });
}
const fromChoices = (c: FormField['options']) =>
  (c ?? []).map((o) => (o.label.en ? `${o.label.ar} | ${o.label.en}` : o.label.ar)).join('\n');

export function newField(
  type: FormFieldType,
  existing: readonly FormField[],
  label: string,
): FormField {
  let n = existing.length + 1;
  while (existing.some((f) => f.id === `${type}_${n}`)) n++;
  const base: FormField = { id: `${type}_${n}`, type, label: { ar: label } };
  if (type === 'select') return { ...base, options: [{ id: 'o1', label: { ar: '١' } }] };
  if (type === 'checklist') return { ...base, items: [{ id: 'o1', label: { ar: '١' } }] };
  if (type === 'timer') return { ...base, seconds: 300 };
  return base;
}

/** محرر حقل واحد في منشئ النماذج. */
export function FormFieldEditor({
  field,
  onChange,
  onRemove,
  onMove,
}: {
  field: FormField;
  onChange: (f: FormField) => void;
  onRemove: () => void;
  onMove: (dir: -1 | 1) => void;
}) {
  const t = useTranslations('console.builder');
  const Icon = FIELD_ICON[field.type];
  const id = `fe-${field.id}`;
  const num = (v: string) => (v.trim() === '' ? undefined : Number(v));

  return (
    <li className="flex flex-col gap-3 rounded-lg border border-border p-3">
      <div className="flex items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded bg-bg px-2 py-1 text-caption font-semibold">
          <Icon aria-hidden size={14} />
          {t(`fields.${field.type}`)}
        </span>
        <span className="flex-1" />
        <IconButton
          size="compact"
          icon={ChevronUp}
          label={t('moveUp')}
          onClick={() => onMove(-1)}
        />
        <IconButton
          size="compact"
          icon={ChevronDown}
          label={t('moveDown')}
          onClick={() => onMove(1)}
        />
        <IconButton size="compact" icon={Trash2} label={t('removeField')} onClick={onRemove} />
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <Field htmlFor={`${id}-ar`} label={t('fieldLabelAr')}>
          <TextInput
            id={`${id}-ar`}
            dir="rtl"
            value={field.label.ar}
            onChange={(e) => onChange({ ...field, label: { ...field.label, ar: e.target.value } })}
          />
        </Field>
        <Field htmlFor={`${id}-en`} label={t('fieldLabelEn')}>
          <TextInput
            id={`${id}-en`}
            dir="ltr"
            value={field.label.en ?? ''}
            onChange={(e) => onChange({ ...field, label: { ...field.label, en: e.target.value } })}
          />
        </Field>
      </div>
      {field.type === 'number' && (
        <div className="grid grid-cols-3 gap-3">
          <Field htmlFor={`${id}-unit`} label={t('unit')}>
            <TextInput
              id={`${id}-unit`}
              value={field.unit ?? ''}
              placeholder="°C"
              onChange={(e) => onChange({ ...field, unit: e.target.value || undefined })}
            />
          </Field>
          <Field htmlFor={`${id}-min`} label={t('min')}>
            <TextInput
              id={`${id}-min`}
              type="number"
              lang="en"
              value={field.min ?? ''}
              onChange={(e) => onChange({ ...field, min: num(e.target.value) })}
            />
          </Field>
          <Field htmlFor={`${id}-max`} label={t('max')}>
            <TextInput
              id={`${id}-max`}
              type="number"
              lang="en"
              value={field.max ?? ''}
              onChange={(e) => onChange({ ...field, max: num(e.target.value) })}
            />
          </Field>
        </div>
      )}
      {(field.type === 'select' || field.type === 'checklist') && (
        <Field
          htmlFor={`${id}-opts`}
          label={field.type === 'select' ? t('options') : t('items')}
          hint={t('choicesHint')}
        >
          <TextArea
            id={`${id}-opts`}
            rows={4}
            defaultValue={fromChoices(field.type === 'select' ? field.options : field.items)}
            onBlur={(e) =>
              onChange(
                field.type === 'select'
                  ? { ...field, options: toChoices(e.target.value) }
                  : { ...field, items: toChoices(e.target.value) },
              )
            }
          />
        </Field>
      )}
      {field.type === 'qr' && (
        <Field htmlFor={`${id}-qr`} label={t('expectedCode')} hint={t('expectedCodeHint')}>
          <TextInput
            id={`${id}-qr`}
            dir="ltr"
            value={field.expected ?? ''}
            onChange={(e) => onChange({ ...field, expected: e.target.value || undefined })}
          />
        </Field>
      )}
      {field.type === 'timer' && (
        <Field htmlFor={`${id}-sec`} label={t('timerMinutes')}>
          <TextInput
            id={`${id}-sec`}
            type="number"
            lang="en"
            min={1}
            value={Math.round((field.seconds ?? 60) / 60)}
            onChange={(e) =>
              onChange({ ...field, seconds: Math.max(1, Number(e.target.value)) * 60 })
            }
            className="w-32"
          />
        </Field>
      )}
      <Switch
        checked={field.required !== false}
        onChange={(v) => onChange({ ...field, required: v ? undefined : false })}
        label={t('required')}
      />
    </li>
  );
}

export function AddFieldButtons({ onAdd }: { onAdd: (type: FormFieldType) => void }) {
  const t = useTranslations('console.builder');
  return (
    <div className="flex flex-wrap gap-2">
      {FORM_FIELD_TYPES.map((type) => (
        <Button
          key={type}
          size="compact"
          variant="secondary"
          icon={FIELD_ICON[type]}
          onClick={() => onAdd(type)}
        >
          {t(`fields.${type}`)}
        </Button>
      ))}
    </div>
  );
}
