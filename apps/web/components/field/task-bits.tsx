'use client';

import type { EvaluatedItem, ReadinessResult } from '@tick/domain';
import { isLate } from '@tick/domain';
import type { Locale } from '@tick/i18n';
import {
  Beef,
  Box,
  Camera,
  CircleAlert,
  CircleCheck,
  Clock,
  CloudUpload,
  CookingPot,
  Droplets,
  FileBadge,
  Flame,
  Hourglass,
  IdCard,
  type LucideIcon,
  MessageCircle,
  Milk,
  Package,
  Snowflake,
  SprayCan,
  Thermometer,
  Truck,
  Wheat,
  Wrench,
  Zap,
  Croissant,
  CupSoda,
  Cog,
  HardHat,
  ListChecks,
  Signpost,
  Leaf,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { StatusBadge } from '@/components/status-badge';
import { badgeFor } from '@/components/status';
import { Avatar, Thumb } from '@/components/ui/primitives';
import { ReadinessRing } from '@/components/ui/readiness-ring';
import { itemOf, personOf, readinessOf } from '@/demo/store';
import { lt, type Asset, type Company, type ItemCategory, type Task } from '@/demo/types';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { useFmt } from '@/lib/format';

export const CATEGORY_ICON: Record<ItemCategory, LucideIcon> = {
  grains: Wheat,
  meat: Beef,
  produce: Leaf,
  spices: Flame,
  oils: Droplets,
  dairy: Milk,
  bakery: Croissant,
  drinks: CupSoda,
  packaging: Package,
  hygiene: SprayCan,
  parts: Cog,
  consumables: Box,
};

export const ASSET_ICON: Record<Asset['kind'], LucideIcon> = {
  pot: CookingPot,
  burner: Flame,
  oven: Flame,
  fridge: Snowflake,
  vehicle: Truck,
  probe: Thermometer,
  tool: Wrench,
  ppe: HardHat,
  platform: Signpost,
};

const STRIPE: Record<Task['status'], string> = {
  new: 'border-s-status-new',
  checking: 'border-s-status-checking',
  blocked: 'border-s-status-blocked',
  ready: 'border-s-status-ready',
  in_progress: 'border-s-status-in-progress',
  pending_approval: 'border-s-status-pending-approval',
  completed: 'border-s-status-completed',
  cancelled: 'border-s-status-cancelled',
};

/** وصف الحلقة لقارئ الشاشة. */
export function useRingLabel() {
  const t = useTranslations('readiness');
  const locale = useLocale() as Locale;
  return (co: Company, r: ReadinessResult) => {
    const missing = r.items
      .filter((i) => i.state === 'missing')
      .map((i) => requirementName(co, i, locale));
    return (
      t('ringA11y', { met: r.met, total: r.total }) +
      (missing.length ? ` ${t('missingList', { list: missing.join('، ') })}` : '')
    );
  };
}

export function requirementName(co: Company, item: EvaluatedItem, locale: Locale): string {
  const r = item.requirement;
  switch (r.kind) {
    case 'material':
      return lt(itemOf(co, r.itemId).name, locale);
    case 'asset': {
      const a = co.assets.find((x) => x.id === r.assetId);
      return a ? lt(a.name, locale) : r.assetId;
    }
    default:
      return '';
  }
}

export function TaskCard({
  co,
  task,
  now,
  showAssignee,
}: {
  co: Company;
  task: Task;
  now: Date;
  showAssignee?: boolean;
}) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const ringLabel = useRingLabel();
  const active = ['new', 'checking', 'blocked', 'ready'].includes(task.status);
  const readiness = readinessOf(co, task, now);
  const due = fmt.due(task.dueAt, now);
  const late = isLate(task.status, new Date(task.dueAt), now);
  const assignee = personOf(co, task.assigneeId);
  const conv = co.conversations.find((c) => c.id === task.conversationId);
  const done = task.steps.filter((s) => s.done).length;
  const blocker = readiness.items.find((i) => i.state === 'missing');
  const shortage = co.shortages.find((s) => s.taskId === task.id && s.status !== 'resolved');
  const keeper = co.people.find((p) => p.role === 'warehouse_keeper');

  return (
    <Link
      href={task.status === 'in_progress' ? `/m/tasks/${task.id}/run` : `/m/tasks/${task.id}`}
      className={cn(
        'group flex gap-4 rounded-xl border border-s-4 border-border bg-surface p-4 shadow-sm transition-shadow duration-fast hover:shadow-md',
        STRIPE[task.status],
      )}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={badgeFor(task.status)} />
          {late && <StatusBadge status="late" />}
          {task.priority === 'urgent' && (
            <span className="inline-flex items-center gap-1 text-caption font-bold text-status-blocked">
              <Zap aria-hidden size={16} />
              {t('priority.urgent')}
            </span>
          )}
          {task.pendingSync && (
            <span className="inline-flex items-center gap-1 text-caption font-semibold text-offline-icon">
              <CloudUpload aria-hidden size={16} />
              {t('sync.waiting')}
            </span>
          )}
        </div>
        <h3 className="line-clamp-2 text-card-title font-bold text-text">
          {lt(task.title, locale)}
        </h3>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-label text-text-secondary">
          <span className="inline-flex items-center gap-1.5">
            <Clock aria-hidden size={18} />
            <span className="tabular-nums">{fmt.time(task.dueAt)}</span>
          </span>
          {task.status !== 'completed' && (
            <span
              className={cn('font-semibold', due.late ? 'text-status-late' : 'text-text-secondary')}
            >
              {due.text}
            </span>
          )}
        </p>
        {task.status === 'blocked' && blocker && (
          <p className="flex items-start gap-1.5 text-label font-semibold text-status-blocked">
            <CircleAlert aria-hidden size={18} className="mt-0.5 shrink-0" />
            <span>
              {blocker.requirement.kind === 'material'
                ? t('readiness.shortLine', {
                    what: requirementName(co, blocker, locale),
                    qty: fmt.qty(blocker.shortage ?? 0, blocker.requirement.unit),
                  })
                : t(`reasons.${blocker.reason}`)}
              {shortage && keeper && (
                <span className="font-normal text-text-secondary">
                  {' '}
                  · {t('readiness.followedBy', { name: lt(keeper.name, locale) })}
                </span>
              )}
            </span>
          </p>
        )}
        {task.status === 'in_progress' && (
          <p className="text-label font-semibold text-status-in-progress">
            {t('run.stepOf', {
              current: Math.min(done + 1, task.steps.length),
              total: task.steps.length,
            })}
          </p>
        )}
        {(showAssignee || (conv && conv.unread > 0)) && (
          <div className="flex items-center gap-3 pt-1">
            {showAssignee && assignee && (
              <span className="inline-flex items-center gap-2 text-label text-text-secondary">
                <Avatar name={lt(assignee.name, locale)} size={28} />
                {lt(assignee.name, locale)}
              </span>
            )}
            {conv && conv.unread > 0 && (
              <span className="inline-flex items-center gap-1 text-label font-semibold text-primary">
                <MessageCircle aria-hidden size={18} />
                <span className="tabular-nums">{conv.unread}</span>
                <span className="sr-only">{t('chat.unread')}</span>
              </span>
            )}
          </div>
        )}
      </div>
      {active ? (
        <ReadinessRing
          size="md"
          states={readiness.items.map((i) => i.state)}
          outcome={readiness.outcome}
          label={ringLabel(co, readiness)}
        />
      ) : (
        <ReadinessRing
          size="md"
          states={[]}
          outcome="ready"
          label={t(`status.${badgeFor(task.status)}`)}
          className={task.status === 'completed' ? 'opacity-60' : undefined}
        />
      )}
    </Link>
  );
}

const KIND_ICON: Record<EvaluatedItem['requirement']['kind'], LucideIcon> = {
  material: Package,
  asset: Wrench,
  condition_photo: Camera,
  person_qualification: IdCard,
  permit: FileBadge,
  site_check: ListChecks,
  predecessor: Hourglass,
};

const STATE_STYLE = {
  met: { icon: CircleCheck, className: 'text-status-ready' },
  missing: { icon: CircleAlert, className: 'text-status-blocked' },
  pending: { icon: Hourglass, className: 'text-status-checking' },
} as const;

/** سطر المتطلب (البرومبت §10.6): أيقونة النوع، الاسم مع الصورة، المطلوب مقابل المتوفر، الحالة، والإجراء. */
export function RequirementRow({
  co,
  task,
  item,
  action,
  extra,
}: {
  co: Company;
  task: Task;
  item: EvaluatedItem;
  action?: React.ReactNode;
  extra?: React.ReactNode;
}) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const r = item.requirement;
  const state = STATE_STYLE[item.state];
  const StateIcon = state.icon;

  let thumbIcon: LucideIcon = KIND_ICON[r.kind];
  let name = '';
  let detail: React.ReactNode = null;

  if (r.kind === 'material') {
    const it = itemOf(co, r.itemId);
    thumbIcon = CATEGORY_ICON[it.category];
    name = lt(it.name, locale);
    detail = (
      <span className="tabular-nums">
        {t('readiness.required', { qty: fmt.qty(r.required, r.unit) })}
        <span aria-hidden> · </span>
        <span
          className={item.state === 'missing' ? 'font-semibold text-status-blocked' : undefined}
        >
          {t('readiness.available', { qty: fmt.qty(r.available, r.unit) })}
        </span>
      </span>
    );
  } else if (r.kind === 'asset') {
    const a = co.assets.find((x) => x.id === r.assetId);
    thumbIcon = a ? ASSET_ICON[a.kind] : Wrench;
    name = a ? lt(a.name, locale) : r.assetId;
    detail = (
      <span>
        {a?.code}
        {r.calibrationDueAt && (
          <>
            <span aria-hidden> · </span>
            {t('readiness.calibration', { date: fmt.date(r.calibrationDueAt) })}
          </>
        )}
      </span>
    );
  } else if (r.kind === 'condition_photo') {
    name = t('readiness.cleanPhoto');
    detail = t('readiness.cleanPhotoHint');
  } else if (r.kind === 'person_qualification') {
    const p = personOf(co, task.assigneeId);
    name = p?.documents[0] ? lt(p.documents[0].type, locale) : t('readiness.document');
    detail = r.expiresAt ? t('readiness.expires', { date: fmt.date(r.expiresAt) }) : null;
  } else if (r.kind === 'permit') {
    name = t('readiness.permitToWork');
    detail = r.expiresAt ? t('readiness.validUntil', { time: fmt.time(r.expiresAt) }) : null;
  } else if (r.kind === 'site_check') {
    name = t('readiness.siteCheck');
  } else if (r.kind === 'predecessor') {
    const pre = co.tasks.find((x) => x.id === r.taskId);
    name = pre ? lt(pre.title, locale) : '';
    detail = t('readiness.predecessor');
  }

  return (
    <li className="flex flex-col gap-3 py-4 first:pt-2 last:pb-2">
      <div className="flex items-center gap-3">
        <Thumb icon={thumbIcon} size={48} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-body font-semibold text-text">{name}</span>
          {detail && <span className="text-caption text-text-secondary">{detail}</span>}
        </div>
        <span
          className={cn(
            'inline-flex shrink-0 items-center gap-1.5 text-label font-bold',
            state.className,
          )}
        >
          <StateIcon aria-hidden size={22} strokeWidth={2.5} />
          <span className="hidden sm:inline">{t(`reqState.${item.state}`)}</span>
          <span className="sr-only sm:hidden">{t(`reqState.${item.state}`)}</span>
        </span>
      </div>
      {item.state !== 'met' && (
        <div className="flex flex-col gap-2 ps-15">
          <p
            className={cn(
              'text-label font-semibold',
              item.state === 'missing' ? 'text-status-blocked' : 'text-status-checking',
            )}
          >
            {item.reason === 'shortage' && r.kind === 'material'
              ? t('reasons.shortage', { qty: fmt.qty(item.shortage ?? 0, r.unit) })
              : t(`reasons.${item.reason}`)}
          </p>
          {extra}
          {action}
        </div>
      )}
    </li>
  );
}
