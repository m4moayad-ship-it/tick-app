import { isLate } from '@tick/domain';
import { onHand } from './store';
import type { Company } from './types';

/** مؤشرات النظرة العامة (البرومبت §10.8.1). نفس الحساب في الجوال والويب. */
export function overviewMetrics(co: Company, now: Date) {
  const tasks = co.tasks.filter((t) => t.status !== 'cancelled');
  const completed = tasks.filter((t) => t.status === 'completed');
  const onTime = completed.filter((t) => t.completedAt && t.completedAt <= t.dueAt).length;
  const workers = co.people.filter((p) =>
    ['worker', 'supervisor', 'warehouse_keeper'].includes(p.role),
  );
  const lowStock = co.items.filter((i) => onHand(co, i.id, now) < i.minQty);
  const nearExpiry = co.items.filter((i) =>
    i.batches.some(
      (b) =>
        b.qty > 0 &&
        b.expiresAt &&
        new Date(b.expiresAt) > now &&
        new Date(b.expiresAt).getTime() - now.getTime() < 3 * 86_400_000,
    ),
  );
  return {
    total: tasks.length,
    completed: completed.length,
    onTimePct: completed.length ? Math.round((onTime / completed.length) * 100) : 100,
    blocked: tasks.filter((t) => t.status === 'blocked').length,
    late: tasks.filter((t) => isLate(t.status, new Date(t.dueAt), now)).length,
    present: workers.filter((p) => p.checkedInAt).length,
    expected: workers.filter((p) => p.onShift).length,
    shortages: co.shortages.filter((s) => s.status !== 'resolved').length,
    lowStock: lowStock.length,
    nearExpiry: nearExpiry.length,
    pendingApproval: tasks.filter((t) => t.status === 'pending_approval').length,
    inProgress: tasks.filter((t) => t.status === 'in_progress').length,
  };
}
