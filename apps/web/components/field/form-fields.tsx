'use client';

import type { FieldCheck, FormField } from '@tick/domain';
import type { Locale } from '@tick/i18n';
import {
  Camera as CameraIcon,
  CircleCheck,
  LocateFixed,
  QrCode,
  Timer,
  TriangleAlert,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { SignaturePad } from '@/components/field/signature-pad';
import { Button } from '@/components/ui/button';
import { Field, TextArea, TextInput } from '@/components/ui/forms';
import { lt, type LocalizedText } from '@/demo/types';
import { cn } from '@/lib/cn';
import { useQrScanner } from '@/lib/use-qr-scanner';
import { useFmt, useNow } from '@/lib/format';

export type FormValue =
  | string
  | number
  | string[]
  | { lat: number; lng: number; accuracy?: number }
  | { started_at: string; ended_at?: string }
  | null;

const BUILT_IN_UNITS = new Set(['kg', 'g', 'l', 'pcs', 'box', 'can', 'tray', 'set']);

/**
 * حقل نموذج واحد في منفذ الخطوات: نص، رقم بوحدة ونطاق، اختيار، قائمة تحقق، صورة، توقيع،
 * تاريخ/وقت، موقع، مسح QR، عدّاد مؤقت. التحقق النهائي في القاعدة؛ هنا نفس القواعد للعرض الفوري.
 */
export function FormFieldInput({
  field,
  value,
  check,
  onChange,
  onPhoto,
  onSignature,
}: {
  field: FormField;
  value: FormValue | undefined;
  check: FieldCheck | undefined;
  onChange: (v: FormValue) => void;
  /** يفتح الكاميرا ويرجع معرّف الصورة المسجّلة */
  onPhoto: (hint: string) => void;
  /** يرفع صورة التوقيع ويرجع معرّفها */
  onSignature: (dataUrl: string | null) => void;
}) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const id = `f-${field.id}`;
  const label = lt(field.label as LocalizedText, locale);
  const unit = field.unit
    ? BUILT_IN_UNITS.has(field.unit)
      ? t(`units.${field.unit as 'kg'}`)
      : field.unit
    : '';
  const error =
    check && check !== 'ok' && check !== 'out_of_range' && check !== 'required'
      ? t(`run.checks.${check}`)
      : undefined;

  switch (field.type) {
    case 'number': {
      const range =
        field.min !== undefined && field.max !== undefined
          ? t('run.rangeAllowed', { min: field.min, max: field.max, unit })
          : field.min !== undefined
            ? t('run.minAllowed', { min: field.min, unit })
            : field.max !== undefined
              ? t('run.maxAllowed', { max: field.max, unit })
              : undefined;
      return (
        <Field htmlFor={id} label={label} hint={range} error={error}>
          <div className="relative">
            <TextInput
              id={id}
              inputMode="decimal"
              lang="en"
              value={typeof value === 'number' || typeof value === 'string' ? String(value) : ''}
              aria-invalid={check === 'out_of_range' || Boolean(error) || undefined}
              onChange={(e) => {
                const raw = e.target.value.replace(/[^\d.-]/g, '');
                onChange(raw === '' || raw === '-' ? null : Number(raw));
              }}
              className={cn(
                'pe-14 text-h2 font-bold tabular-nums',
                check === 'out_of_range' && 'border-status-blocked',
              )}
            />
            <span className="pointer-events-none absolute end-4 top-1/2 -translate-y-1/2 text-label font-semibold text-text-secondary">
              {unit}
            </span>
          </div>
          {check === 'out_of_range' && (
            <p
              role="alert"
              className="inline-flex items-start gap-2 rounded-lg bg-status-blocked-subtle p-3 text-label font-semibold text-status-blocked"
            >
              <TriangleAlert aria-hidden size={18} className="mt-0.5 shrink-0" />
              {t('run.outOfRangeStop', { value: String(value), unit })}
            </p>
          )}
        </Field>
      );
    }
    case 'text':
      return (
        <Field htmlFor={id} label={label} error={error}>
          <TextArea
            id={id}
            rows={3}
            maxLength={1000}
            value={typeof value === 'string' ? value : ''}
            onChange={(e) => onChange(e.target.value)}
          />
        </Field>
      );
    case 'select':
      return (
        <fieldset className="flex flex-col gap-2">
          <legend className="pb-1 text-label font-semibold">{label}</legend>
          <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
            {(field.options ?? []).map((o) => (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={value === o.id}
                onClick={() => onChange(o.id)}
                className={cn(
                  'min-h-touch-min rounded-xl border-2 px-4 text-body font-semibold',
                  value === o.id
                    ? 'border-primary bg-primary-subtle text-primary'
                    : 'border-border bg-surface',
                )}
              >
                {lt(o.label as LocalizedText, locale)}
              </button>
            ))}
          </div>
        </fieldset>
      );
    case 'checklist': {
      const checked = new Set(Array.isArray(value) ? value : []);
      return (
        <fieldset className="flex flex-col gap-1">
          <legend className="pb-2 text-label font-semibold">{label}</legend>
          {(field.items ?? []).map((it) => (
            <label
              key={it.id}
              className="flex min-h-touch-min cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-bg"
            >
              <input
                type="checkbox"
                checked={checked.has(it.id)}
                onChange={(e) => {
                  const next = new Set(checked);
                  if (e.target.checked) next.add(it.id);
                  else next.delete(it.id);
                  onChange([...next]);
                }}
                className="size-7 shrink-0 accent-primary"
              />
              <span className="text-body">{lt(it.label as LocalizedText, locale)}</span>
            </label>
          ))}
        </fieldset>
      );
    }
    case 'photo':
      return (
        <div className="flex flex-col gap-2">
          <span className="text-label font-semibold">{label}</span>
          {value ? (
            <p className="inline-flex items-center gap-2 text-label font-semibold text-status-ready">
              <CircleCheck aria-hidden size={20} />
              {t('run.photoAttached')}
            </p>
          ) : null}
          <Button
            size="field"
            variant={value ? 'secondary' : 'primary'}
            icon={CameraIcon}
            onClick={() => onPhoto(label)}
          >
            {value ? t('camera.retake') : t('readiness.takePhoto')}
          </Button>
        </div>
      );
    case 'signature':
      return (
        <SignaturePad
          label={label}
          clearLabel={t('run.clearSignature')}
          onChange={(signed, dataUrl) => onSignature(signed ? (dataUrl ?? null) : null)}
        />
      );
    case 'datetime':
      return (
        <Field htmlFor={id} label={label} error={error}>
          <TextInput
            id={id}
            type="datetime-local"
            lang="en"
            value={typeof value === 'string' ? toLocalInput(value) : ''}
            onChange={(e) =>
              onChange(e.target.value ? new Date(e.target.value).toISOString() : null)
            }
          />
        </Field>
      );
    case 'location':
      return (
        <LocationField
          label={label}
          value={value as { lat: number; lng: number; accuracy?: number } | null}
          onChange={onChange}
        />
      );
    case 'qr':
      return (
        <QrField
          label={label}
          value={typeof value === 'string' ? value : null}
          mismatch={check === 'qr_mismatch'}
          onChange={onChange}
        />
      );
    case 'timer':
      return (
        <TimerField
          label={label}
          seconds={field.seconds ?? 0}
          value={value as { started_at: string; ended_at?: string } | null}
          onChange={onChange}
          format={(s) => fmt.duration(s / 60)}
        />
      );
  }
}

function toLocalInput(iso: string): string {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function LocationField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: { lat: number; lng: number; accuracy?: number } | null;
  onChange: (v: FormValue) => void;
}) {
  const t = useTranslations('run');
  const [state, setState] = useState<'idle' | 'locating' | 'denied'>('idle');
  return (
    <div className="flex flex-col gap-2">
      <span className="text-label font-semibold">{label}</span>
      {value && (
        <p
          className="inline-flex items-center gap-2 text-label font-semibold text-status-ready"
          dir="ltr"
        >
          <CircleCheck aria-hidden size={20} />
          {value.lat.toFixed(5)}, {value.lng.toFixed(5)}
          {value.accuracy ? ` ±${Math.round(value.accuracy)} m` : ''}
        </p>
      )}
      {state === 'denied' && (
        <p className="text-label font-semibold text-status-blocked">{t('locationDenied')}</p>
      )}
      <Button
        size="field"
        variant="secondary"
        icon={LocateFixed}
        loading={state === 'locating'}
        onClick={() => {
          setState('locating');
          navigator.geolocation?.getCurrentPosition(
            (p) => {
              setState('idle');
              onChange({
                lat: p.coords.latitude,
                lng: p.coords.longitude,
                accuracy: p.coords.accuracy,
              });
            },
            () => setState('denied'),
            { enableHighAccuracy: true, timeout: 10_000 },
          );
        }}
      >
        {t('captureLocation')}
      </Button>
    </div>
  );
}

/** مسح QR: BarcodeDetector حيث يتوفر، وإلا jsQR (مجاني) على إطارات الكاميرا، مع إدخال يدوي احتياطي. */
function QrField({
  label,
  value,
  mismatch,
  onChange,
}: {
  label: string;
  value: string | null;
  mismatch: boolean;
  onChange: (v: FormValue) => void;
}) {
  const t = useTranslations('run');
  const [scanning, setScanning] = useState(false);
  const { video, failed } = useQrScanner(scanning, (v) => {
    onChange(v);
    setScanning(false);
  });

  return (
    <div className="flex flex-col gap-2">
      <span className="text-label font-semibold">{label}</span>
      {scanning && !failed && (
        <video
          ref={video}
          playsInline
          muted
          className="aspect-square w-full rounded-xl bg-text object-cover"
        />
      )}
      {value && (
        <p
          className={cn(
            'inline-flex items-center gap-2 text-label font-semibold',
            mismatch ? 'text-status-blocked' : 'text-status-ready',
          )}
          dir="ltr"
        >
          {mismatch ? (
            <TriangleAlert aria-hidden size={20} />
          ) : (
            <CircleCheck aria-hidden size={20} />
          )}
          {value}
        </p>
      )}
      {mismatch && (
        <p className="text-label font-semibold text-status-blocked">{t('qrMismatch')}</p>
      )}
      <Button size="field" variant="secondary" icon={QrCode} onClick={() => setScanning((s) => !s)}>
        {scanning ? t('stopScan') : t('scanQr')}
      </Button>
      {failed && (
        <TextInput
          aria-label={t('qrManual')}
          placeholder={t('qrManual')}
          dir="ltr"
          onChange={(e) => onChange(e.target.value.trim() || null)}
        />
      )}
    </div>
  );
}

/** عدّاد مؤقت: لا يكتمل الحقل إلا بعد مرور المدة (مثل تبريد 20 دقيقة أو تهوية قبل الدخول). */
function TimerField({
  label,
  seconds,
  value,
  onChange,
  format,
}: {
  label: string;
  seconds: number;
  value: { started_at: string; ended_at?: string } | null;
  onChange: (v: FormValue) => void;
  format: (s: number) => string;
}) {
  const t = useTranslations('run');
  const now = useNow(1000);
  const started = value?.started_at ? Date.parse(value.started_at) : null;
  const elapsed = started ? Math.max(0, (now.getTime() - started) / 1000) : 0;
  const left = Math.max(0, seconds - elapsed);
  const finished = Boolean(value?.ended_at);

  return (
    <div className="flex flex-col gap-2">
      <span className="text-label font-semibold">{label}</span>
      <p
        className={cn(
          'inline-flex items-center gap-2 text-h2 font-bold tabular-nums',
          finished ? 'text-status-ready' : 'text-text',
        )}
        aria-live="polite"
      >
        <Timer aria-hidden size={26} />
        {finished ? t('timerDone') : started ? format(left) : format(seconds)}
      </p>
      {!started && (
        <Button
          size="field"
          variant="secondary"
          icon={Timer}
          onClick={() => onChange({ started_at: new Date().toISOString() })}
        >
          {t('startTimer')}
        </Button>
      )}
      {started && !finished && (
        <Button
          size="field"
          icon={CircleCheck}
          disabled={left > 0}
          disabledReason={t('timerWait')}
          onClick={() =>
            onChange({ started_at: value!.started_at, ended_at: new Date().toISOString() })
          }
        >
          {t('finishTimer')}
        </Button>
      )}
    </div>
  );
}
