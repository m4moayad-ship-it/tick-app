'use client';

import { isLate, type ItemState, type ReadinessOutcome } from '@tick/domain';
import type { Locale } from '@tick/i18n';
import {
  Camera as CameraIcon,
  CircleAlert,
  CircleCheck,
  Clock,
  FileBadge,
  Flag,
  Hourglass,
  IdCard,
  ListChecks,
  Package,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { Camera, type CameraResult } from '@/components/field/camera';
import { CATEGORY_ICON } from '@/components/field/task-bits';
import { useSession } from '@/components/session-provider';
import { StatusBadge } from '@/components/status-badge';
import { badgeFor } from '@/components/status';
import { Avatar, Thumb } from '@/components/ui/primitives';
import { ReadinessRing } from '@/components/ui/readiness-ring';
import { lt, type ItemCategory, type LocalizedText } from '@/demo/types';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { useFmt } from '@/lib/format';
import { assetUrl } from '@/lib/inventory';
import { PendingBadge, useMyOutbox } from '@/components/field/sync-bits';
import {
  currentPosition,
  PRE_START,
  uploadTaskPhoto,
  type TaskError,
  type TaskRequirement,
  type TaskRow,
} from '@/lib/tasks';

const STRIPE: Record<string, string> = {
  new: 'border-s-status-new',
  checking: 'border-s-status-checking',
  blocked: 'border-s-status-blocked',
  ready: 'border-s-status-ready',
  in_progress: 'border-s-status-in-progress',
  pending_approval: 'border-s-status-pending-approval',
  completed: 'border-s-status-completed',
  cancelled: 'border-s-status-cancelled',
};

export function outcomeOf(states: readonly string[]): ReadinessOutcome {
  return states.includes('missing') ? 'blocked' : states.includes('pending') ? 'checking' : 'ready';
}

/** بطاقة مهمة (البرومبت §10.6) من القاعدة: الحالة، الموعد، سبب التوقف، الخطوة، والحلقة. */
export function LiveTaskCard({
  task,
  now,
  showAssignee,
  href,
  unitLabel,
}: {
  task: TaskRow;
  now: Date;
  showAssignee?: boolean;
  href?: string;
  unitLabel?: (unitId: string | null | undefined) => string;
}) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const active = PRE_START.includes(task.status);
  const states = task.task_requirements.map((r) => r.state as ItemState);
  const met = states.filter((s) => s === 'met').length;
  const due = fmt.due(task.due_at, now);
  const late = isLate(task.status, new Date(task.due_at), now);
  const blocker = task.task_requirements.find((r) => r.state === 'missing');
  const mine = useMyOutbox().filter((o) => o.scope.kind === 'task' && o.scope.id === task.id);
  const waiting = mine.length > 0;
  // الخطوات المنجزة بلا اتصال تُحسب حتى تصل
  const pendingSteps = new Set(
    mine
      .filter((o) => o.op === 'task_complete_step' && o.status === 'pending')
      .map((o) => o.scope.position),
  );
  const done = task.task_steps.filter(
    (s) => s.status === 'done' || pendingSteps.has(s.position),
  ).length;

  return (
    <Link
      href={
        href ?? (task.status === 'in_progress' ? `/m/tasks/${task.id}/run` : `/m/tasks/${task.id}`)
      }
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
          {task.flagged && (
            <span className="inline-flex items-center gap-1 text-caption font-bold text-status-blocked">
              <Flag aria-hidden size={16} />
              {t('run.flagged')}
            </span>
          )}
          {waiting && <PendingBadge />}
        </div>
        <h3 className="line-clamp-2 text-card-title font-bold text-text">
          {lt(task.title as LocalizedText, locale)}
        </h3>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-label text-text-secondary">
          <span className="inline-flex items-center gap-1.5">
            <Clock aria-hidden size={18} />
            <span className="tabular-nums">{fmt.time(task.due_at)}</span>
          </span>
          {task.status !== 'completed' && task.status !== 'cancelled' && (
            <span
              className={cn('font-semibold', due.late ? 'text-status-late' : 'text-text-secondary')}
            >
              {due.text}
            </span>
          )}
          <span className="tabular-nums">{task.code}</span>
        </p>
        {task.status === 'blocked' && blocker && (
          <p className="flex items-start gap-1.5 text-label font-semibold text-status-blocked">
            <CircleAlert aria-hidden size={18} className="mt-0.5 shrink-0" />
            <span>
              {t(`reasons.${blocker.reason as 'shortage'}`, {
                qty: `${fmt.number(Number(blocker.shortage ?? 0))} ${unitLabel?.(blocker.items?.unit_id) ?? ''}`.trim(),
              })}
            </span>
          </p>
        )}
        {task.status === 'in_progress' && (
          <p className="text-label font-semibold text-status-in-progress">
            {t('run.stepOf', {
              current: Math.min(done + 1, task.task_steps.length),
              total: task.task_steps.length,
            })}
          </p>
        )}
        {showAssignee && (
          <span className="inline-flex items-center gap-2 pt-1 text-label text-text-secondary">
            {task.assignee ? (
              <>
                <Avatar name={lt(task.assignee.full_name as LocalizedText, locale)} size={28} />
                {lt(task.assignee.full_name as LocalizedText, locale)}
              </>
            ) : (
              t('tasks.groupTask')
            )}
          </span>
        )}
      </div>
      <ReadinessRing
        size="md"
        states={active ? states : []}
        outcome={active ? outcomeOf(states) : 'ready'}
        label={
          active
            ? t('readiness.ringA11y', { met, total: states.length })
            : t(`status.${badgeFor(task.status)}`)
        }
        className={!active && task.status === 'completed' ? 'opacity-60' : undefined}
      />
    </Link>
  );
}

const KIND_ICON: Record<string, LucideIcon> = {
  material: Package,
  condition_photo: CameraIcon,
  site_check: ListChecks,
  predecessor: Hourglass,
  asset: Wrench,
  person_qualification: IdCard,
  permit: FileBadge,
};
const STATE_STYLE = {
  met: { icon: CircleCheck, className: 'text-status-ready' },
  missing: { icon: CircleAlert, className: 'text-status-blocked' },
  pending: { icon: Hourglass, className: 'text-status-checking' },
} as const;

/** سطر متطلب (البرومبت §10.6): أيقونة النوع أو صورة الصنف، المطلوب مقابل المتوفر، الحالة، والإجراء. */
export function LiveRequirementRow({
  req,
  categoryIcon,
  unit,
  predecessorTitle,
  action,
}: {
  req: TaskRequirement;
  categoryIcon?: ItemCategory;
  unit: string;
  predecessorTitle?: string;
  action?: ReactNode;
}) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const state = STATE_STYLE[req.state as ItemState];
  const StateIcon = state.icon;
  const qty = (n: number) => `${fmt.number(n)} ${unit}`;

  let name = '';
  let detail: ReactNode = null;
  if (req.kind === 'material' && req.items) {
    name = lt(req.items.name as LocalizedText, locale);
    const available = Math.max(0, Number(req.qty ?? 0) - Number(req.shortage ?? 0));
    detail = (
      <span className="tabular-nums">
        {t('readiness.required', { qty: qty(Number(req.qty)) })}
        <span aria-hidden> · </span>
        <span className={req.state === 'missing' ? 'font-semibold text-status-blocked' : undefined}>
          {t('readiness.available', {
            qty: req.state === 'missing' ? qty(available) : qty(Number(req.qty)),
          })}
        </span>
      </span>
    );
  } else if (req.kind === 'condition_photo') {
    name = req.label ? lt(req.label as LocalizedText, locale) : t('readiness.cleanPhoto');
    detail = t('readiness.cleanPhotoHint');
  } else if (req.kind === 'site_check') {
    name = req.label ? lt(req.label as LocalizedText, locale) : t('readiness.siteCheck');
    detail = t('readiness.siteCheck');
  } else if (req.kind === 'predecessor') {
    name = predecessorTitle ?? t('readiness.predecessor');
    detail = t('readiness.predecessor');
  } else if (req.kind === 'asset') {
    name = req.assets
      ? lt(req.assets.name as LocalizedText, locale)
      : t(`assetKinds.${(req.asset_kind ?? 'other') as 'pot'}`);
    detail = req.assets ? (
      <span>
        <bdi dir="ltr">{req.assets.code}</bdi>
        {req.assets.calibration_due && (
          <>
            <span aria-hidden> · </span>
            {t('readiness.calibration', {
              date: fmt.date(`${req.assets.calibration_due}T12:00:00Z`),
            })}
          </>
        )}
      </span>
    ) : null;
  } else if (req.kind === 'person_qualification') {
    name = req.document_types
      ? lt(req.document_types.name as LocalizedText, locale)
      : t('readiness.document');
  } else if (req.kind === 'permit') {
    name = req.label ? lt(req.label as LocalizedText, locale) : t('readiness.permitToWork');
    detail = req.permit_valid_until ? (
      <span>
        <bdi dir="ltr">{req.permit_ref}</bdi> ·{' '}
        {t('readiness.validUntil', {
          time: `${fmt.date(req.permit_valid_until)} ${fmt.time(req.permit_valid_until)}`,
        })}
      </span>
    ) : null;
  }

  return (
    <li className="flex flex-col gap-3 py-4 first:pt-2 last:pb-2">
      <div className="flex items-center gap-3">
        <Thumb
          icon={
            req.kind === 'material' && categoryIcon
              ? CATEGORY_ICON[categoryIcon]
              : (KIND_ICON[req.kind] ?? Package)
          }
          src={req.kind === 'material' ? assetUrl(req.items?.image_path) : null}
          size={48}
        />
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
          <span className="hidden sm:inline">{t(`reqState.${req.state as ItemState}`)}</span>
          <span className="sr-only sm:hidden">{t(`reqState.${req.state as ItemState}`)}</span>
        </span>
      </div>
      {req.state !== 'met' && (
        <div className="flex flex-col gap-2 ps-15">
          <p
            className={cn(
              'text-label font-semibold',
              req.state === 'missing' ? 'text-status-blocked' : 'text-status-checking',
            )}
          >
            {req.reason === 'shortage'
              ? t('reasons.shortage', { qty: qty(Number(req.shortage ?? 0)) })
              : t(`reasons.${req.reason as 'photo_required'}`)}
          </p>
          {action}
        </div>
      )}
    </li>
  );
}

/**
 * كاميرا المهمة: الختم (الوقت، الموقع الجغرافي، الموقع، المهمة، الشركة) يُطبع على الصورة نفسها،
 * ثم البصمة وكشف التكرار والرفع الخاص والتسجيل.
 */
export function useTaskCamera(
  task: { id: string; code: string; title: unknown; company_id: string } | null,
  siteName: string,
) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const { session } = useSession();
  const [req, setReq] = useState<{
    purpose: 'step' | 'final' | 'condition' | 'field' | 'signature';
    step?: number;
    hint?: string;
    onDone: (r: { id: string; duplicateOf: string | null; queued?: boolean }) => void;
  } | null>(null);
  const [coords, setCoords] = useState<GeolocationCoordinates | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TaskError | null>(null);

  const open = (r: NonNullable<typeof req>) => {
    setError(null);
    setReq(r);
    void currentPosition().then(setCoords);
  };
  const now = new Date().toISOString();
  const watermark = task
    ? [
        `${fmt.dateLong(now)} ${fmt.time(now)}`,
        coords
          ? `${siteName} · ${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`
          : siteName,
        `${task.code} · ${lt(task.title as LocalizedText, locale)}`,
        session?.company ? lt(session.company.name as LocalizedText, locale) : '',
      ].filter(Boolean)
    : [];

  const element = (
    <Camera
      open={req !== null}
      hint={req?.hint}
      watermark={watermark}
      demoFallback={Boolean(session?.isDemo)}
      onClose={() => setReq(null)}
      onUse={async (photo: CameraResult) => {
        if (!task || !req || !session) return;
        const current = req;
        setReq(null);
        setBusy(true);
        try {
          const res = await uploadTaskPhoto({
            user: session.profile.id,
            companyId: task.company_id,
            taskId: task.id,
            purpose: current.purpose,
            step: current.step,
            dataUrl: photo.dataUrl,
            takenAt: photo.takenAt,
            coords,
          });
          if ('error' in res) return setError(res.error);
          current.onDone(res);
        } catch {
          setError('failed');
        } finally {
          setBusy(false);
        }
      }}
    />
  );
  return { open, element, busy, error, label: t('camera.title') };
}
