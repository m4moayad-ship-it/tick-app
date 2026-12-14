import type { LucideIcon } from 'lucide-react';
import { LoaderCircle } from 'lucide-react';
import type { ButtonHTMLAttributes, ComponentType, ReactNode } from 'react';
import { cn } from '@/lib/cn';

export type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'danger' | 'ghost';
/** primary = 64 (الإجراء الرئيسي للموظف)، field = 56، console = 44، compact = 36. */
export type ButtonSize = 'primary' | 'field' | 'console' | 'compact';

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-primary text-on-primary shadow-sm hover:bg-primary-hover disabled:bg-bg disabled:text-text-secondary disabled:shadow-none disabled:ring-1 disabled:ring-inset disabled:ring-border-strong',
  secondary:
    'border border-border-input bg-surface text-text hover:bg-bg disabled:text-text-tertiary disabled:border-border',
  tertiary: 'bg-primary-subtle text-primary hover:bg-primary-subtle/70 disabled:text-text-tertiary',
  danger:
    'bg-status-blocked text-on-primary hover:opacity-90 disabled:bg-bg disabled:text-text-secondary disabled:ring-1 disabled:ring-inset disabled:ring-border-strong',
  ghost: 'text-text-secondary hover:bg-bg hover:text-text disabled:text-text-tertiary',
};

const SIZES: Record<ButtonSize, string> = {
  primary: 'min-h-touch-primary rounded-xl px-6 text-card-title font-semibold gap-3',
  field: 'min-h-touch-min rounded-xl px-5 text-label font-semibold gap-2.5',
  console: 'min-h-touch-console rounded-lg px-4 text-label font-semibold gap-2',
  compact: 'min-h-touch-compact rounded-md px-3 text-caption font-semibold gap-1.5',
};

const ICON_SIZE: Record<ButtonSize, number> = { primary: 28, field: 24, console: 20, compact: 16 };

type IconProps = { size?: number; strokeWidth?: number; 'aria-hidden'?: boolean };

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** أيقونة Lucide، أو رمز بنفس الشكل مثل شعار Google. */
  icon?: LucideIcon | ComponentType<IconProps>;
  iconEnd?: LucideIcon;
  /** يعكس أيقونة النهاية في RTL (للأسهم فقط). */
  flipIconEnd?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  /** سبب التعطيل: يظهر تحت الزر ويُقرأ لقارئ الشاشة (البرومبت §10.6). */
  disabledReason?: ReactNode;
}

export function Button({
  variant = 'primary',
  size = 'field',
  icon: Icon,
  iconEnd: IconEnd,
  flipIconEnd,
  loading,
  fullWidth,
  disabledReason,
  className,
  children,
  disabled,
  type = 'button',
  id,
  ...rest
}: ButtonProps) {
  const reasonId = disabledReason && id ? `${id}-reason` : undefined;
  const button = (
    <button
      type={type}
      id={id}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      aria-describedby={reasonId}
      className={cn(
        'inline-flex select-none items-center justify-center transition-colors duration-fast ease-standard disabled:cursor-not-allowed',
        VARIANTS[variant],
        SIZES[size],
        fullWidth && 'w-full',
        className,
      )}
      {...rest}
    >
      {loading ? (
        <LoaderCircle
          aria-hidden
          size={ICON_SIZE[size]}
          className="animate-spin motion-reduce:animate-none"
        />
      ) : (
        Icon && <Icon aria-hidden size={ICON_SIZE[size]} strokeWidth={2.25} />
      )}
      {children && <span className="text-balance">{children}</span>}
      {IconEnd && (
        <IconEnd
          aria-hidden
          size={ICON_SIZE[size]}
          strokeWidth={2.25}
          className={flipIconEnd ? 'rtl:-scale-x-100' : undefined}
        />
      )}
    </button>
  );

  if (!disabledReason || !disabled) return button;
  return (
    <div className={cn('flex flex-col gap-1.5', fullWidth && 'w-full')}>
      {button}
      <p id={reasonId} className="text-center text-caption text-text-secondary">
        {disabledReason}
      </p>
    </div>
  );
}

/** زر أيقونة فقط: التسمية إلزامية لقارئ الشاشة. */
export function IconButton({
  icon: Icon,
  label,
  size = 'field',
  variant = 'ghost',
  flip,
  className,
  ...rest
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
  icon: LucideIcon;
  label: string;
  size?: ButtonSize;
  variant?: ButtonVariant;
  flip?: boolean;
}) {
  const box = {
    primary: 'size-touch-primary',
    field: 'size-touch-min',
    console: 'size-touch-console',
    compact: 'size-touch-compact',
  }[size];
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full transition-colors duration-fast',
        VARIANTS[variant],
        box,
        className,
      )}
      {...rest}
    >
      <Icon
        aria-hidden
        size={ICON_SIZE[size]}
        strokeWidth={2.25}
        className={flip ? 'rtl:-scale-x-100' : undefined}
      />
    </button>
  );
}
