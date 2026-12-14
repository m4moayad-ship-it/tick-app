'use client';

import type { Coverage, RequestStatus, StaffState } from '@tick/domain';
import {
  AlarmClock,
  Ban,
  Check,
  CircleCheck,
  CircleDashed,
  Coffee,
  Footprints,
  Hourglass,
  LogOut,
  Moon,
  OctagonX,
  TriangleAlert,
  UserCheck,
  UserPlus,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/cn';

type Look = { icon: LucideIcon; className: string };

const BADGE = {
  ready: 'bg-badge-ready-bg text-badge-ready-fg',
  checking: 'bg-badge-checking-bg text-badge-checking-fg',
  blocked: 'bg-badge-blocked-bg text-badge-blocked-fg',
  progress: 'bg-badge-in-progress-bg text-badge-in-progress-fg',
  muted: 'bg-badge-cancelled-bg text-badge-cancelled-fg',
  new: 'bg-badge-new-bg text-badge-new-fg ring-1 ring-inset ring-status-new',
};

/** حالة الشخص: لون + أيقونة + نص دائماً. */
export const STATE_LOOK: Record<StaffState | 'temp' | 'overdue', Look> = {
  on_duty: { icon: UserCheck, className: BADGE.ready },
  break: { icon: Coffee, className: BADGE.checking },
  overdue: { icon: AlarmClock, className: BADGE.blocked },
  off_site: { icon: Footprints, className: BADGE.progress },
  left: { icon: LogOut, className: BADGE.muted },
  none: { icon: CircleDashed, className: BADGE.new },
  temp: { icon: UserPlus, className: BADGE.new },
};

export const COVERAGE_LOOK: Record<
  Coverage,
  Look & { tone: 'ready' | 'checking' | 'blocked' | 'neutral' }
> = {
  covered: { icon: CircleCheck, className: BADGE.ready, tone: 'ready' },
  thin: { icon: TriangleAlert, className: BADGE.checking, tone: 'checking' },
  empty: { icon: OctagonX, className: BADGE.blocked, tone: 'blocked' },
  idle: { icon: Moon, className: BADGE.muted, tone: 'neutral' },
};

function Pill({ look, text, size = 'md' }: { look: Look; text: string; size?: 'sm' | 'md' }) {
  const Icon = look.icon;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full font-semibold',
        size === 'md' ? 'min-h-9 px-3 py-1 text-label' : 'min-h-7 px-2 py-0.5 text-caption',
        look.className,
      )}
    >
      <Icon aria-hidden size={size === 'md' ? 18 : 14} strokeWidth={2.5} className="shrink-0" />
      <span>{text}</span>
    </span>
  );
}

export function StaffStateBadge({
  state,
  overdue,
  size,
}: {
  state: StaffState | 'temp';
  overdue?: boolean | null;
  size?: 'sm' | 'md';
}) {
  const t = useTranslations('field');
  const look = state === 'break' && overdue ? STATE_LOOK.overdue : STATE_LOOK[state];
  return <Pill look={look} size={size} text={t(`state.${state}`)} />;
}

export function CoverageBadge({ coverage, size }: { coverage: Coverage; size?: 'sm' | 'md' }) {
  const t = useTranslations('fieldOps.coverage');
  return <Pill look={COVERAGE_LOOK[coverage]} size={size} text={t(coverage)} />;
}

const REQUEST_LOOK: Record<RequestStatus, Look & { tone: string }> = {
  pending_peer: { icon: Hourglass, className: BADGE.checking, tone: 'text-status-checking' },
  pending: { icon: Hourglass, className: BADGE.checking, tone: 'text-status-checking' },
  approved: { icon: Check, className: BADGE.ready, tone: 'text-status-ready' },
  rejected: { icon: X, className: BADGE.blocked, tone: 'text-status-blocked' },
  cancelled: { icon: Ban, className: BADGE.muted, tone: 'text-text-tertiary' },
};

/** حالة طلب الإجازة/الاستئذان/التبديل: لون + أيقونة + نص */
export function RequestStatusLabel({ status }: { status: RequestStatus }) {
  const t = useTranslations('field.requests');
  return <Pill look={REQUEST_LOOK[status]} size="sm" text={t(`status.${status}`)} />;
}
