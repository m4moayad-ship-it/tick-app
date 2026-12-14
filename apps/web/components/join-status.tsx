import {
  AlarmClock,
  Ban,
  CheckCheck,
  CircleCheck,
  Hourglass,
  OctagonX,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';

export type JoinBadge =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'cancelled'
  | 'active'
  | 'used'
  | 'full'
  | 'expired'
  | 'revoked';

/** حالة طلب الانضمام أو الدعوة: لون + أيقونة + نص دائماً (البرومبت §2.3). */
const STYLES: Record<JoinBadge, { icon: LucideIcon; className: string }> = {
  pending: {
    icon: Hourglass,
    className: 'bg-badge-pending-approval-bg text-badge-pending-approval-fg',
  },
  approved: { icon: CheckCheck, className: 'bg-badge-completed-bg text-badge-completed-fg' },
  rejected: { icon: OctagonX, className: 'bg-badge-blocked-bg text-badge-blocked-fg' },
  cancelled: { icon: Ban, className: 'bg-badge-cancelled-bg text-badge-cancelled-fg' },
  active: { icon: CircleCheck, className: 'bg-badge-ready-bg text-badge-ready-fg' },
  used: { icon: CheckCheck, className: 'bg-badge-completed-bg text-badge-completed-fg' },
  full: { icon: Users, className: 'bg-badge-cancelled-bg text-badge-cancelled-fg' },
  expired: { icon: AlarmClock, className: 'bg-badge-late-bg text-badge-late-fg' },
  revoked: { icon: Ban, className: 'bg-badge-cancelled-bg text-badge-cancelled-fg' },
};

export function JoinStatusBadge({ status }: { status: JoinBadge }) {
  const t = useTranslations('joinStatus');
  const { icon: Icon, className } = STYLES[status];
  return (
    <span
      className={`inline-flex min-h-9 shrink-0 items-center gap-2 rounded-full px-3 py-1 text-label font-semibold ${className}`}
    >
      <Icon aria-hidden size={18} />
      {t(status)}
    </span>
  );
}
