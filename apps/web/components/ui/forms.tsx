'use client';

import type { LucideIcon } from 'lucide-react';
import { Eye, EyeOff, Minus, Plus, Search } from 'lucide-react';
import { useId, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { haptic } from '@/lib/haptics';

const FIELD =
  'w-full rounded-lg border border-border-input bg-surface px-4 text-body text-text placeholder:text-text-tertiary focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring aria-invalid:border-status-blocked min-h-touch-min [[data-surface=console]_&]:min-h-touch-console';

export function Field({
  label,
  hint,
  error,
  children,
  htmlFor,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  children: ReactNode;
  htmlFor: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-label font-semibold">
        {label}
      </label>
      {children}
      {error ? (
        <p
          id={`${htmlFor}-error`}
          role="alert"
          className="text-caption font-semibold text-status-blocked"
        >
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${htmlFor}-hint`} className="text-caption text-text-secondary">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

/** حقول الأرقام والوقت والتاريخ تعرض أرقاماً لاتينية دائماً، والمتصفح يتبع lang للحقل. */
const LATIN_DIGIT_TYPES = new Set(['number', 'time', 'date', 'datetime-local', 'tel']);

export function TextInput({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  const latin =
    LATIN_DIGIT_TYPES.has(rest.type ?? '') ||
    rest.inputMode === 'decimal' ||
    rest.inputMode === 'numeric';
  return <input lang={latin ? 'en' : undefined} className={cn(FIELD, className)} {...rest} />;
}

/** كلمة السر بزر إظهار/إخفاء (يُكتب من اليسار دائماً، ونصا الزر من المستدعي). */
export function PasswordInput({
  showLabel,
  hideLabel,
  className,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { showLabel: string; hideLabel: string }) {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return (
    <div dir="ltr" className="relative">
      <input
        type={visible ? 'text' : 'password'}
        lang="en"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className={cn(FIELD, 'pe-14', className)}
        {...rest}
      />
      <button
        type="button"
        aria-label={visible ? hideLabel : showLabel}
        aria-pressed={visible}
        onClick={() => setVisible((v) => !v)}
        className="absolute inset-y-0 end-0 inline-flex min-w-touch-min items-center justify-center rounded-e-lg text-text-secondary hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
      >
        <Icon aria-hidden size={22} />
      </button>
    </div>
  );
}

export function TextArea({
  className,
  ...rest
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(FIELD, 'min-h-28 py-3', className)} {...rest} />;
}

export function SearchInput({
  label,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <div className="relative">
      <Search
        aria-hidden
        size={20}
        className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-text-tertiary"
      />
      <input type="search" aria-label={label} className={cn(FIELD, 'ps-12')} {...rest} />
    </div>
  );
}

/** رمز التحقق: 6 مربعات 56، لصق الرمز كاملاً، وقراءة تلقائية من الرسالة (autocomplete). */
export function OtpInput({
  value,
  onChange,
  label,
  invalid,
}: {
  value: string;
  onChange: (code: string) => void;
  label: string;
  invalid?: boolean;
}) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const groupId = useId();
  const digits = Array.from({ length: 6 }, (_, i) => value[i] ?? '');

  const set = (index: number, raw: string) => {
    const clean = raw.replace(/\D/g, '');
    if (clean.length > 1) {
      const code = clean.slice(0, 6);
      onChange(code);
      refs.current[Math.min(code.length, 5)]?.focus();
      return;
    }
    const next = digits.slice();
    next[index] = clean;
    onChange(next.join('').slice(0, 6));
    if (clean && index < 5) refs.current[index + 1]?.focus();
  };

  return (
    <div role="group" aria-labelledby={groupId} dir="ltr" className="flex justify-center gap-2">
      <span id={groupId} className="sr-only">
        {label}
      </span>
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          lang="en"
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          maxLength={i === 0 ? 6 : 1}
          aria-label={`${label} ${i + 1}`}
          aria-invalid={invalid || undefined}
          value={d}
          onChange={(e) => set(i, e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Backspace' && !d && i > 0) refs.current[i - 1]?.focus();
          }}
          className={cn(
            // تنكمش على الشاشات الضيقة (375) بدل أن تدفع الصفحة للتمرير الأفقي
            'h-touch-min min-w-0 max-w-touch-min flex-1 rounded-lg border-2 border-border-input bg-surface text-center text-h1 font-bold tabular-nums text-text focus:border-primary focus:outline-none aria-invalid:border-status-blocked',
          )}
        />
      ))}
    </div>
  );
}

/** إدخال الكمية: أزرار كبيرة + لوحة أرقام + الوحدة دائماً (البرومبت §10.6). */
export function QuantityStepper({
  value,
  onChange,
  unit,
  step = 1,
  min = 0,
  label,
  decreaseLabel,
  increaseLabel,
  hint,
}: {
  value: number;
  onChange: (v: number) => void;
  unit: string;
  step?: number;
  min?: number;
  label: string;
  decreaseLabel: string;
  increaseLabel: string;
  hint?: ReactNode;
}) {
  const id = useId();
  const change = (delta: number) => {
    haptic('tap');
    onChange(Math.max(min, Math.round((value + delta) * 1000) / 1000));
  };
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-label font-semibold">
        {label}
      </label>
      <div className="flex items-stretch gap-2">
        <button
          type="button"
          aria-label={decreaseLabel}
          onClick={() => change(-step)}
          disabled={value <= min}
          className="inline-flex size-touch-primary shrink-0 items-center justify-center rounded-xl border border-border-input bg-surface text-text disabled:text-text-tertiary"
        >
          <Minus aria-hidden size={28} />
        </button>
        <div className="relative flex-1">
          <input
            id={id}
            type="number"
            lang="en"
            inputMode="decimal"
            min={min}
            step={step}
            value={Number.isFinite(value) ? value : ''}
            onChange={(e) => onChange(Math.max(min, Number(e.target.value)))}
            className="h-full min-h-touch-primary w-full rounded-xl border border-border-input bg-surface pe-16 ps-4 text-center text-display font-bold tabular-nums focus:border-primary focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
          />
          <span className="pointer-events-none absolute end-4 top-1/2 -translate-y-1/2 text-label font-semibold text-text-secondary">
            {unit}
          </span>
        </div>
        <button
          type="button"
          aria-label={increaseLabel}
          onClick={() => change(step)}
          className="inline-flex size-touch-primary shrink-0 items-center justify-center rounded-xl bg-primary text-on-primary"
        >
          <Plus aria-hidden size={28} />
        </button>
      </div>
      {hint && <p className="text-caption text-text-secondary">{hint}</p>}
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  description,
  icon: Icon,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  icon?: LucideIcon;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <label
      htmlFor={id}
      className={cn(
        'flex min-h-touch-min items-center gap-3 py-2',
        disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
      )}
    >
      {Icon && <Icon aria-hidden size={24} className="shrink-0 text-text-secondary" />}
      <span className="flex flex-1 flex-col">
        <span className="text-label font-semibold">{label}</span>
        {description && <span className="text-caption text-text-secondary">{description}</span>}
      </span>
      <input
        id={id}
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden
        className="relative h-8 w-14 shrink-0 rounded-full bg-border-strong transition-colors duration-fast peer-checked:bg-primary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus-ring after:absolute after:top-1 after:size-6 after:rounded-full after:bg-surface after:shadow-sm after:transition-[inset-inline-start] after:duration-fast after:start-1 peer-checked:after:start-7"
      />
    </label>
  );
}

/** رقائق اختيار (فلاتر وأسباب جاهزة). */
export function ChipGroup<T extends string>({
  options,
  value,
  onChange,
  label,
  multiple,
}: {
  options: Array<{ value: T; label: ReactNode; count?: number; icon?: LucideIcon }>;
  value: T[];
  onChange: (v: T[]) => void;
  label: string;
  multiple?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const active = value.includes(o.value);
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={active}
            onClick={() =>
              onChange(
                multiple
                  ? active
                    ? value.filter((v) => v !== o.value)
                    : [...value, o.value]
                  : [o.value],
              )
            }
            className={cn(
              'inline-flex min-h-touch-console items-center gap-2 rounded-full border px-4 text-label font-semibold transition-colors duration-fast',
              active
                ? 'border-primary bg-primary text-on-primary'
                : 'border-border bg-surface text-text hover:border-border-input',
            )}
          >
            {o.icon && <o.icon aria-hidden size={18} />}
            {o.label}
            {o.count !== undefined && (
              <span
                className={cn('tabular-nums', active ? 'text-on-primary' : 'text-text-secondary')}
              >
                {o.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
