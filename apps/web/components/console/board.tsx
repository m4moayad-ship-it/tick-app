'use client';

import type { TaskStatus } from '@tick/domain';
import type { Locale } from '@tick/i18n';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { useRingLabel } from '@/components/field/task-bits';
import { badgeFor } from '@/components/status';
import { Avatar } from '@/components/ui/primitives';
import { ReadinessRing } from '@/components/ui/readiness-ring';
import { personOf, readinessOf } from '@/demo/store';
import { lt, type Company, type Task } from '@/demo/types';
import { cn } from '@/lib/cn';
import { useFmt } from '@/lib/format';

export const BOARD_COLUMNS: Array<{
  id: 'blocked' | 'checking' | 'ready' | 'in_progress' | 'pending_approval' | 'completed';
  statuses: TaskStatus[];
  tone: string;
}> = [
  { id: 'blocked', statuses: ['blocked'], tone: 'border-t-status-blocked' },
  { id: 'checking', statuses: ['new', 'checking'], tone: 'border-t-status-checking' },
  { id: 'ready', statuses: ['ready'], tone: 'border-t-status-ready' },
  { id: 'in_progress', statuses: ['in_progress'], tone: 'border-t-status-in-progress' },
  {
    id: 'pending_approval',
    statuses: ['pending_approval'],
    tone: 'border-t-status-pending-approval',
  },
  { id: 'completed', statuses: ['completed'], tone: 'border-t-status-completed' },
];

/**
 * هل تغيّرت حالة المهمة منذ فتح اللوحة؟ البطاقة نفسها تُعاد بناؤها بمفتاح الحالة،
 * فتعمل حركة الوميض مرة واحدة عند كل تغيّر (لا عند أول تحميل).
 */
function useChanged(task: Task): boolean {
  const [initial] = useState(task.status);
  return task.status !== initial;
}

function BoardCard({
  co,
  task,
  now,
  onOpen,
}: {
  co: Company;
  task: Task;
  now: Date;
  onOpen: (t: Task) => void;
}) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const ringLabel = useRingLabel();
  const changed = useChanged(task);
  const r = readinessOf(co, task, now);
  const who = personOf(co, task.assigneeId);
  const due = fmt.due(task.dueAt, now);
  const active = ['new', 'checking', 'blocked', 'ready'].includes(task.status);
  return (
    <button
      key={task.status}
      type="button"
      onClick={() => onOpen(task)}
      className={cn(
        'flex w-full flex-col gap-2 rounded-lg border border-border bg-surface p-3 text-start shadow-sm hover:border-border-input',
        changed && 'tk-flash',
      )}
    >
      <span className="flex items-start justify-between gap-2">
        <span className="line-clamp-2 text-label font-semibold">{lt(task.title, locale)}</span>
        <ReadinessRing
          size="sm"
          states={active ? r.items.map((i) => i.state) : []}
          outcome={active ? r.outcome : 'ready'}
          label={active ? ringLabel(co, r) : t(`status.${badgeFor(task.status)}`)}
        />
      </span>
      <span className="flex items-center justify-between gap-2 text-caption text-text-secondary">
        <span className="inline-flex items-center gap-1.5 truncate">
          {who && <Avatar name={lt(who.name, locale)} size={20} />}
          {who && lt(who.name, locale).split(' ')[0]}
        </span>
        <span
          className={cn(
            'tabular-nums',
            due.late && task.status !== 'completed' && 'font-semibold text-status-late',
          )}
        >
          {fmt.time(task.dueAt)}
        </span>
      </span>
    </button>
  );
}

/** اللوحة الحية بالحالات (البرومبت §10.8.1) — تُستخدم أيضاً كعرض كانبان في صفحة المهام. */
export function LiveBoard({
  co,
  tasks,
  now,
  onOpen,
}: {
  co: Company;
  tasks: Task[];
  now: Date;
  onOpen: (t: Task) => void;
}) {
  const t = useTranslations('console.board');
  return (
    <div className="grid auto-cols-[minmax(14rem,1fr)] grid-flow-col gap-3 overflow-x-auto pb-2">
      {BOARD_COLUMNS.map((col) => {
        const items = tasks.filter((x) => col.statuses.includes(x.status));
        return (
          <section
            key={col.id}
            aria-label={t(col.id)}
            className={cn('flex min-h-48 flex-col gap-2 rounded-lg border-t-4 bg-bg p-2', col.tone)}
          >
            <h3 className="flex items-center justify-between px-1 pt-1 text-label font-bold">
              {t(col.id)}
              <span className="tabular-nums text-text-secondary">{items.length}</span>
            </h3>
            {items.map((task) => (
              <BoardCard key={task.id} co={co} task={task} now={now} onOpen={onOpen} />
            ))}
          </section>
        );
      })}
    </div>
  );
}
