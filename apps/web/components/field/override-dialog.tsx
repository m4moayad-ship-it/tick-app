'use client';

import { ShieldAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { Dialog } from '@/components/ui/dialog';
import { ChipGroup, Field, TextArea } from '@/components/ui/forms';
import { HoldButton } from '@/components/ui/hold-button';
import { InlineAlert } from '@/components/ui/primitives';

export const OVERRIDE_REASONS = ['substitute', 'small', 'emergency'] as const;
export type OverrideReason = (typeof OVERRIDE_REASONS)[number];

/** نافذة التجاوز (البرومبت §10.7.10): ملخص الناقص، أسباب جاهزة + نص إلزامي، ضغط مطوّل، وتنويه بالتسجيل. */
export function OverrideDialog({
  open,
  onClose,
  missing,
  error,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  /** كل بند ناقص كسطر جاهز للعرض */
  missing: Array<{ id: string; label: string }>;
  error?: string | null;
  onConfirm: (reason: OverrideReason, note: string) => void;
}) {
  const t = useTranslations();
  const [reason, setReason] = useState<OverrideReason[]>([]);
  const [note, setNote] = useState('');
  const noteId = useId();
  const valid = reason.length === 1 && note.trim().length >= 3;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      variant="sheet"
      title={t('override.title')}
      description={t('override.body')}
      closeLabel={t('common.close')}
      footer={
        <div className="flex w-full flex-col gap-2">
          {error && (
            <p role="alert" className="text-label font-semibold text-status-blocked">
              {error}
            </p>
          )}
          <HoldButton
            label={t('override.hold')}
            tone="danger"
            icon={ShieldAlert}
            disabled={!valid}
            disabledReason={t('override.needReason')}
            hint={t('override.logged')}
            onConfirm={() => {
              onConfirm(reason[0]!, note.trim());
              setReason([]);
              setNote('');
            }}
            confirm={{
              title: t('override.title'),
              body: t('override.logged'),
              confirmLabel: t('override.confirm'),
              cancelLabel: t('common.cancel'),
              closeLabel: t('common.close'),
            }}
          />
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        <InlineAlert tone="danger" icon={ShieldAlert} title={t('override.missing')}>
          <ul className="list-inside list-disc">
            {missing.map((m) => (
              <li key={m.id}>{m.label}</li>
            ))}
          </ul>
        </InlineAlert>
        <fieldset className="flex flex-col gap-2">
          <legend className="pb-2 text-label font-semibold">{t('override.reason')}</legend>
          <ChipGroup
            label={t('override.reason')}
            value={reason}
            onChange={(v) => setReason(v as OverrideReason[])}
            options={OVERRIDE_REASONS.map((r) => ({ value: r, label: t(`override.reasons.${r}`) }))}
          />
        </fieldset>
        <Field htmlFor={noteId} label={t('override.note')} hint={t('override.noteHint')}>
          <TextArea
            id={noteId}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t('override.notePlaceholder')}
          />
        </Field>
      </div>
    </Dialog>
  );
}
