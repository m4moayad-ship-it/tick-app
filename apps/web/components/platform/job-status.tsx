'use client';

import type { JobStatus } from '@tick/domain';
import {
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleHelp,
  Clock,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/cn';

/** حالة المهمة: لون + أيقونة + نص. كل ما ليس "تعمل" أحمر */
const STATUS: Record<JobStatus, { icon: LucideIcon; cls: string }> = {
  ok: { icon: CircleCheck, cls: 'bg-badge-ready-bg text-badge-ready-fg' },
  late: { icon: Clock, cls: 'bg-status-blocked-subtle text-status-blocked' },
  failed: { icon: CircleAlert, cls: 'bg-status-blocked-subtle text-status-blocked' },
  never: { icon: CircleDashed, cls: 'bg-status-blocked-subtle text-status-blocked' },
  missing: { icon: CircleHelp, cls: 'bg-status-blocked-subtle text-status-blocked' },
};

export function JobStatusTag({ status }: { status: JobStatus }) {
  const t = useTranslations('platform.health.status');
  const { icon: Icon, cls } = STATUS[status];
  return (
    <span
      data-status={status}
      className={cn(
        'inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-caption font-bold',
        cls,
      )}
    >
      <Icon aria-hidden size={16} />
      {t(status)}
    </span>
  );
}
