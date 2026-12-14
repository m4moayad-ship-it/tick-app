import type { LucideIcon } from 'lucide-react';
import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** بطاقة: 16 في الميدان، 12 في اللوحة (البرومبت §10.3). */
export function Card({
  className,
  as: Tag = 'div',
  ...rest
}: HTMLAttributes<HTMLElement> & { as?: 'div' | 'section' | 'article' | 'li' }) {
  return (
    <Tag
      className={cn(
        'rounded-xl border border-border bg-surface shadow-sm [[data-surface=console]_&]:rounded-lg',
        className,
      )}
      {...rest}
    />
  );
}

export function SectionTitle({
  children,
  count,
  action,
  id,
}: {
  children: ReactNode;
  count?: number;
  action?: ReactNode;
  id?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 id={id} className="flex items-center gap-2 text-h2 font-bold">
        {children}
        {count !== undefined && <Counter value={count} tone="neutral" />}
      </h2>
      {action}
    </div>
  );
}

/** عدّاد: رقم بعرض ثابت. */
export function Counter({
  value,
  tone = 'primary',
  label,
}: {
  value: number;
  tone?: 'primary' | 'danger' | 'neutral';
  label?: string;
}) {
  if (value <= 0 && tone !== 'neutral') return null;
  return (
    <span
      aria-label={label}
      className={cn(
        'inline-flex min-w-6 items-center justify-center rounded-full px-1.5 text-caption font-bold tabular-nums',
        tone === 'primary' && 'bg-primary text-on-primary',
        tone === 'danger' && 'bg-status-blocked text-on-primary',
        tone === 'neutral' && 'bg-bg text-text-secondary ring-1 ring-border',
      )}
    >
      {value > 99 ? '99+' : value}
    </span>
  );
}

/** صورة شخصية: الصورة المرفوعة إن وُجدت (رابط موقّع مؤقت)، وإلا الحرف الأول. */
export function Avatar({
  name,
  size = 40,
  className,
  src,
}: {
  name: string;
  size?: number;
  className?: string;
  src?: string | null;
}) {
  if (src)
    return (
      // eslint-disable-next-line @next/next/no-img-element -- رابط موقّع مؤقت من التخزين الخاص
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        className={cn('shrink-0 rounded-full object-cover', className)}
        style={{ width: size / 16 + 'rem', height: size / 16 + 'rem' }}
      />
    );
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('');
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full bg-primary-subtle font-bold text-primary',
        className,
      )}
      style={{
        width: size / 16 + 'rem',
        height: size / 16 + 'rem',
        fontSize: (size * 0.38) / 16 + 'rem',
      }}
    >
      {initials}
    </span>
  );
}

/** صورة الصنف أو المعدة: لوح بأيقونة الفئة (لا صور من الإنترنت). */
export function Thumb({
  icon: Icon,
  size = 48,
  className,
  src,
}: {
  icon: LucideIcon;
  size?: number;
  className?: string;
  /** صورة الصنف إن وُجدت، وإلا أيقونة تصنيفه */
  src?: string | null;
}) {
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- صور الأصناف من تخزين الشركة
      <img
        src={src}
        alt=""
        aria-hidden
        className={cn('shrink-0 rounded-lg bg-bg object-cover ring-1 ring-border', className)}
        style={{ width: size / 16 + 'rem', height: size / 16 + 'rem' }}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-lg bg-bg text-text-secondary ring-1 ring-border',
        className,
      )}
      style={{ width: size / 16 + 'rem', height: size / 16 + 'rem' }}
    >
      <Icon size={size * 0.5} strokeWidth={1.75} />
    </span>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden className={cn('tk-skeleton block rounded-md', className)} />;
}

export function Divider({ className }: { className?: string }) {
  return <hr className={cn('border-border', className)} />;
}

/** شريط تنبيه داخل الصفحة. */
export function InlineAlert({
  tone,
  icon: Icon,
  title,
  children,
  action,
}: {
  tone: 'info' | 'warning' | 'danger' | 'success';
  icon: LucideIcon;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
}) {
  const tones = {
    info: 'bg-status-in-progress-subtle text-status-in-progress',
    warning: 'bg-status-checking-subtle text-status-checking',
    danger: 'bg-status-blocked-subtle text-status-blocked',
    success: 'bg-status-ready-subtle text-status-ready',
  };
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn('flex gap-3 rounded-xl p-4', tones[tone])}
    >
      <Icon aria-hidden size={24} className="mt-0.5 shrink-0" strokeWidth={2.25} />
      <div className="flex flex-1 flex-col gap-1">
        <p className="text-label font-bold">{title}</p>
        {children && <div className="text-body text-text">{children}</div>}
        {action && <div className="pt-2">{action}</div>}
      </div>
    </div>
  );
}

/** حالة فارغة / خطأ / رفض إذن: رسمة + جملة + إجراء واحد (البرومبت §10.9). */
export function StateMessage({
  illustration,
  title,
  body,
  action,
  code,
}: {
  illustration: ReactNode;
  title: ReactNode;
  body?: ReactNode;
  action?: ReactNode;
  code?: string;
}) {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center gap-4 px-4 py-12 text-center">
      <div className="text-primary">{illustration}</div>
      <h2 className="text-h2 font-bold">{title}</h2>
      {body && <p className="text-body text-text-secondary">{body}</p>}
      {action}
      {code && <p className="text-caption tabular-nums text-text-tertiary">{code}</p>}
    </div>
  );
}

export function KeyValue({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-caption text-text-secondary">{label}</dt>
      <dd className="text-label font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
