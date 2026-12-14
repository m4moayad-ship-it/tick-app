'use client';

import type { Locale } from '@tick/i18n';
import type { Tables } from '@tick/db-types';
import { customValuesErrors, type CustomFieldDef, type CustomFieldType } from '@tick/domain';
import { Check } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, TextInput } from '@/components/ui/forms';
import { lt, type LocalizedText } from '@/demo/types';

type Values = Record<string, string | number | null>;

/**
 * تعبئة الحقول المخصصة (المستوى 2) لشخص أو موقع.
 * نتحقق هنا بنفس قواعد القاعدة (packages/domain) لعرض الخطأ قبل الحفظ، والقاعدة ترفض أي قيمة مخالفة على أي حال.
 */
export function CustomFieldsForm({
  id,
  defs,
  values,
  readOnly,
  onSave,
}: {
  id: string;
  defs: Tables<'custom_field_defs'>[];
  values: Values;
  readOnly?: boolean;
  onSave: (values: Values) => Promise<boolean>;
}) {
  const t = useTranslations('console.customFields');
  const locale = useLocale() as Locale;
  const [draft, setDraft] = useState<Values>(values);
  const [errors, setErrors] = useState<string[]>([]);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle');

  if (defs.length === 0) return <p className="text-label text-text-secondary">{t('none')}</p>;

  const shape: CustomFieldDef[] = defs.map((d) => ({
    key: d.key,
    type: d.type as CustomFieldType,
    options: (d.options as string[]) ?? [],
  }));
  const set = (key: string, v: string | number | null) => {
    setDraft({ ...draft, [key]: v });
    setState('idle');
  };

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        // نحفظ فقط الحقول المعرّفة؛ الفارغ يُحذف
        const clean = Object.fromEntries(
          Object.entries(draft).filter(
            ([k, v]) => v !== '' && v !== null && defs.some((d) => d.key === k),
          ),
        );
        const bad = customValuesErrors(shape, clean);
        setErrors(bad);
        if (bad.length) return;
        setState('saving');
        setState((await onSave(clean)) ? 'saved' : 'failed');
      }}
    >
      {defs.map((d) => {
        const fid = `${id}-${d.key}`;
        const v = draft[d.key] ?? '';
        const error = errors.includes(d.key)
          ? t(`invalid.${d.type as CustomFieldType}`)
          : undefined;
        return (
          <Field
            key={d.id}
            htmlFor={fid}
            label={lt(d.label as LocalizedText, locale)}
            error={error}
          >
            {d.type === 'select' ? (
              <select
                id={fid}
                value={String(v)}
                disabled={readOnly}
                onChange={(e) => set(d.key, e.target.value || null)}
                className="min-h-touch-console rounded-lg border border-border-input bg-surface px-3"
              >
                <option value="">—</option>
                {((d.options as string[]) ?? []).map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            ) : (
              <TextInput
                id={fid}
                type={d.type === 'number' ? 'number' : d.type === 'date' ? 'date' : 'text'}
                disabled={readOnly}
                aria-invalid={Boolean(error)}
                value={v}
                onChange={(e) =>
                  set(
                    d.key,
                    d.type === 'number'
                      ? e.target.value === ''
                        ? null
                        : Number(e.target.value)
                      : e.target.value,
                  )
                }
              />
            )}
          </Field>
        );
      })}
      {state === 'failed' && (
        <p role="alert" className="text-caption font-semibold text-status-blocked">
          {t('saveFailed')}
        </p>
      )}
      {!readOnly && (
        <Button
          type="submit"
          size="console"
          variant="secondary"
          className="self-start"
          icon={state === 'saved' ? Check : undefined}
          loading={state === 'saving'}
        >
          {state === 'saved' ? t('saved') : t('save')}
        </Button>
      )}
    </form>
  );
}
