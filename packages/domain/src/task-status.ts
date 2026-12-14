/**
 * آلة حالات المهمة (البرومبت §8، ARCHITECTURE §6).
 * هذا التعريف هو المرجع الوحيد: يولَّد منه جدول task_transitions في قاعدة البيانات،
 * وتستخدمه الواجهة لإظهار الأزرار المسموحة فقط.
 * "متأخرة" ليست حالة بل علامة محسوبة.
 */
export const TASK_STATUSES = [
  'new',
  'checking',
  'blocked',
  'ready',
  'in_progress',
  'pending_approval',
  'completed',
  'cancelled',
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TERMINAL_STATUSES: readonly TaskStatus[] = ['completed', 'cancelled'];

/** الصلاحية المطلوبة لكل انتقال، أو 'system' إذا كان الانتقال آلياً فقط. */
export type TransitionActor = 'system' | `permission:${string}`;

export interface TaskTransition {
  from: TaskStatus;
  to: TaskStatus;
  /** من يحق له تنفيذ الانتقال (يكفي أحدها). */
  by: readonly TransitionActor[];
  /** هل يحتاج سبباً مكتوباً؟ */
  requiresReason?: boolean;
  /** هل يحتاج اتصالاً بالخادم (ARCHITECTURE §7)؟ */
  requiresOnline: boolean;
}

const NON_TERMINAL = TASK_STATUSES.filter((s) => !TERMINAL_STATUSES.includes(s));

export const TASK_TRANSITIONS: readonly TaskTransition[] = [
  // فتح المهمة يبدأ فحص الجاهزية
  { from: 'new', to: 'checking', by: ['system', 'permission:task.execute'], requiresOnline: true },
  // نتيجة الفحص
  { from: 'checking', to: 'ready', by: ['system'], requiresOnline: true },
  { from: 'checking', to: 'blocked', by: ['system'], requiresOnline: true },
  // حل النقص يعيد الفحص تلقائياً
  { from: 'blocked', to: 'checking', by: ['system'], requiresOnline: true },
  // تجاوز المشرف بسبب إلزامي
  {
    from: 'blocked',
    to: 'ready',
    by: ['permission:readiness.override'],
    requiresReason: true,
    requiresOnline: true,
  },
  // جاهزة قد ترجع للفحص إذا تغيّر شيء قبل البدء (مثل تعطل معدة)
  { from: 'ready', to: 'checking', by: ['system'], requiresOnline: true },
  // البدء بالضغط المطوّل
  { from: 'ready', to: 'in_progress', by: ['permission:task.execute'], requiresOnline: true },
  // الإرسال للاعتماد (يعمل بدون اتصال عبر صندوق الصادر)
  {
    from: 'in_progress',
    to: 'pending_approval',
    by: ['permission:task.execute'],
    requiresOnline: false,
  },
  // الاعتماد أو الرفض لخطوة يحددها المشرف
  {
    from: 'pending_approval',
    to: 'completed',
    by: ['permission:task.approve'],
    requiresOnline: true,
  },
  {
    from: 'pending_approval',
    to: 'in_progress',
    by: ['permission:task.approve'],
    requiresReason: true,
    requiresOnline: true,
  },
  // الإلغاء من أي حالة غير نهائية
  ...NON_TERMINAL.map((from): TaskTransition => ({
    from,
    to: 'cancelled',
    by: ['permission:task.cancel'],
    requiresReason: true,
    requiresOnline: true,
  })),
];

export function findTransition(from: TaskStatus, to: TaskStatus): TaskTransition | undefined {
  return TASK_TRANSITIONS.find((t) => t.from === from && t.to === to);
}

export function nextStatuses(from: TaskStatus): TaskStatus[] {
  return TASK_TRANSITIONS.filter((t) => t.from === from).map((t) => t.to);
}

export interface TransitionContext {
  /** صلاحيات المستخدم في الفرع الحالي. */
  permissions: ReadonlySet<string>;
  isSystem?: boolean;
  online: boolean;
  reason?: string;
}

export type TransitionCheck =
  | { ok: true; transition: TaskTransition }
  | { ok: false; error: 'not_allowed' | 'forbidden' | 'offline' | 'reason_required' };

export function canTransition(
  from: TaskStatus,
  to: TaskStatus,
  ctx: TransitionContext,
): TransitionCheck {
  const transition = findTransition(from, to);
  if (!transition) return { ok: false, error: 'not_allowed' };

  const allowed = transition.by.some((actor) =>
    actor === 'system'
      ? ctx.isSystem === true
      : ctx.permissions.has(actor.slice('permission:'.length)),
  );
  if (!allowed) return { ok: false, error: 'forbidden' };
  if (transition.requiresOnline && !ctx.online) return { ok: false, error: 'offline' };
  if (transition.requiresReason && !ctx.reason?.trim()) {
    return { ok: false, error: 'reason_required' };
  }
  return { ok: true, transition };
}

/** "متأخرة": لم تبدأ أو لم تنتهِ وقد تجاوز الوقت موعدها. */
export function isLate(status: TaskStatus, dueAt: Date, now: Date): boolean {
  if (TERMINAL_STATUSES.includes(status) || status === 'pending_approval') return false;
  return now.getTime() > dueAt.getTime();
}
