import { TASK_STATUSES, type TaskStatus } from '@tick/domain';

/** مفاتيح الترجمة لحالات المهمة + علامة "متأخرة". */
export type BadgeStatus =
  | 'new'
  | 'checking'
  | 'blocked'
  | 'ready'
  | 'inProgress'
  | 'pendingApproval'
  | 'completed'
  | 'late'
  | 'cancelled';

const FROM_DOMAIN: Record<TaskStatus, BadgeStatus> = {
  new: 'new',
  checking: 'checking',
  blocked: 'blocked',
  ready: 'ready',
  in_progress: 'inProgress',
  pending_approval: 'pendingApproval',
  completed: 'completed',
  cancelled: 'cancelled',
};

export function badgeFor(status: TaskStatus): BadgeStatus {
  return FROM_DOMAIN[status];
}

/** كل الحالات بترتيب دورة حياة المهمة، و"متأخرة" قبل الملغاة. */
export const ALL_BADGES: BadgeStatus[] = [
  ...TASK_STATUSES.filter((s) => s !== 'cancelled').map(badgeFor),
  'late',
  'cancelled',
];
