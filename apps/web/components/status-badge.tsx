import {
  AlarmClock,
  Ban,
  CheckCheck,
  CircleCheck,
  CircleDot,
  Hourglass,
  OctagonX,
  Play,
  Search,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { BadgeStatus } from './status';

/** الحالة دائماً لون + أيقونة + نص (البرومبت §2.3). الأصناف مكتوبة كاملة ليلتقطها Tailwind. */
const STYLES: Record<BadgeStatus, { icon: LucideIcon; className: string }> = {
  new: {
    icon: CircleDot,
    className: 'bg-badge-new-bg text-badge-new-fg ring-1 ring-inset ring-status-new',
  },
  checking: { icon: Search, className: 'bg-badge-checking-bg text-badge-checking-fg' },
  blocked: { icon: OctagonX, className: 'bg-badge-blocked-bg text-badge-blocked-fg' },
  ready: { icon: CircleCheck, className: 'bg-badge-ready-bg text-badge-ready-fg' },
  inProgress: { icon: Play, className: 'bg-badge-in-progress-bg text-badge-in-progress-fg' },
  pendingApproval: {
    icon: Hourglass,
    className: 'bg-badge-pending-approval-bg text-badge-pending-approval-fg',
  },
  completed: { icon: CheckCheck, className: 'bg-badge-completed-bg text-badge-completed-fg' },
  late: { icon: AlarmClock, className: 'bg-badge-late-bg text-badge-late-fg' },
  cancelled: { icon: Ban, className: 'bg-badge-cancelled-bg text-badge-cancelled-fg' },
};

export function StatusBadge({ status }: { status: BadgeStatus }) {
  const t = useTranslations('status');
  const { icon: Icon, className } = STYLES[status];
  return (
    <span
      className={`inline-flex min-h-9 items-center gap-2 rounded-full px-3 py-1 text-label font-semibold ${className}`}
    >
      {/* الصح والساعة والتشغيل لا تنعكس في RTL، فلا نقلب الأيقونات هنا */}
      <Icon aria-hidden size={18} strokeWidth={2.5} />
      <span className={status === 'cancelled' ? 'line-through decoration-1' : undefined}>
        {t(status)}
      </span>
    </span>
  );
}
