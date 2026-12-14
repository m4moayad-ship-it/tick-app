'use client';

import { checkForm, type FieldCheck } from '@tick/domain';
import type { Locale } from '@tick/i18n';
import type { Tables } from '@tick/db-types';
import {
  Beef,
  Camera as CameraIcon,
  Check,
  CircleAlert,
  ClipboardList,
  CookingPot,
  Flag,
  MessageSquareText,
  Handshake,
  Package,
  Sparkles,
  Thermometer,
  Timer,
  Truck,
  Wheat,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { TaskThread } from '@/components/comms/task-thread';
import { FieldShell } from '@/components/field/field-shell';
import { FormFieldInput, type FormValue } from '@/components/field/form-fields';
import { ListenButton } from '@/components/field/listen-button';
import { OfflineNote, PendingBadge, RejectedOps, useMyOutbox } from '@/components/field/sync-bits';
import { useSession } from '@/components/session-provider';
import { useTaskCamera } from '@/components/field/live-task';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Card, InlineAlert, Skeleton } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { useRouter } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { haptic } from '@/lib/haptics';
import { useFmt, useNow } from '@/lib/format';
import { assetUrl } from '@/lib/inventory';
import { runOp } from '@/lib/offline/outbox';
import { sortedSteps, uploadTaskPhoto, useTask, type TaskError } from '@/lib/tasks';
import { useDb } from '@/lib/use-db';

const MEDIA: Record<string, LucideIcon> = {
  pot: CookingPot,
  rice: Wheat,
  meat: Beef,
  thermometer: Thermometer,
  box: Package,
  truck: Truck,
  handover: Handshake,
  clean: Sparkles,
  checklist: ClipboardList,
  tool: Wrench,
};

type Media = { kind: 'image' | 'video' | 'audio'; path: string };

/** منفذ الخطوات (البرومبت §10.7.5): خطوة لكل شاشة، بالترتيب، والسابقة للعرض فقط. يحفظ في القاعدة. */
export default function RunPage() {
  const { id } = useParams<{ id: string }>();
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const now = useNow(1000);
  const fmt = useFmt();
  const router = useRouter();
  const { session } = useSession();
  const { task: q, events, reload } = useTask(id);
  const outbox = useMyOutbox();
  const task = q.data;
  const site = useDb<Pick<Tables<'sites'>, 'name'>>(
    task && `site-name:${task.site_id}`,
    (db) => db.from('sites').select('name').eq('id', task!.site_id).single(),
    { offline: true },
  );
  const camera = useTaskCamera(
    task ?? null,
    site.data ? lt(site.data.name as LocalizedText, locale) : '',
  );
  const [viewing, setViewing] = useState<number | null>(null);
  const [commentOpen, setCommentOpen] = useState(false);
  const [values, setValues] = useState<Record<string, FormValue>>({});
  const [serverChecks, setServerChecks] = useState<Record<string, string>>({});
  const [stepStart, setStepStart] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TaskError | null>(null);

  if (!task) {
    return (
      <FieldShell live title={t('run.title')} back="/m/tasks" hideNav>
        {q.loading ? (
          <Skeleton className="h-96 rounded-xl" />
        ) : (
          <p className="text-body text-text-secondary">{t('errors.notFound')}</p>
        )}
      </FieldShell>
    );
  }

  // ما أُنجز بلا اتصال يظهر منجزاً بشارة "بانتظار المزامنة" حتى يصل (الخادم هو المرجع)
  const mine = outbox.filter(
    (o) => o.scope.kind === 'task' && o.scope.id === task.id && o.status === 'pending',
  );
  const pendingSteps = new Set(
    mine.filter((o) => o.op === 'task_complete_step').map((o) => o.scope.position),
  );
  const pendingFlag = mine.some((o) => o.op === 'task_complete_step' && o.scope.flag);
  const flagged = task.flagged || pendingFlag;
  const steps = sortedSteps(task).map((s) =>
    pendingSteps.has(s.position)
      ? { ...s, status: 'done', pending: true }
      : { ...s, pending: false },
  );
  const total = steps.length;
  const firstOpen = steps.findIndex((s) => s.status !== 'done');
  const allDone = firstOpen === -1;
  const index = viewing ?? (allDone ? total - 1 : firstOpen);
  const step = steps[index]!;
  const readOnly = step.status === 'done' || viewing !== null || task.status !== 'in_progress';
  const media = (step.media as Media[])[0];
  const Icon = MEDIA[step.media_icon ?? 'checklist'] ?? ClipboardList;
  const elapsed = (now.getTime() - stepStart) / 60_000;
  const over = !readOnly && elapsed > step.expected_minutes && step.expected_minutes > 0;
  const result = checkForm(step.form, values);
  const checks: Record<string, FieldCheck> = Object.fromEntries(
    step.form.map((f) => [
      f.id,
      (serverChecks[f.id] as FieldCheck) ??
        (result.outOfRange.includes(f.id) ? 'out_of_range' : (result.errors[f.id] ?? 'ok')),
    ]),
  );
  const formComplete = Object.keys(result.errors).length === 0;
  const lastRejection = [...(events.data ?? [])].reverse().find((e) => e.kind === 'rejected');
  const rejectedHere =
    lastRejection &&
    (lastRejection.data as { step?: number } | null)?.step === step.position &&
    step.status !== 'done';
  const title = (s: typeof step) => lt(s.title as LocalizedText, locale);
  const text = (s: typeof step) =>
    s.instructions ? lt(s.instructions as LocalizedText, locale) : '';

  const complete = async (photo: string | null) => {
    if (!session) return;
    setBusy(true);
    setError(null);
    const res = await runOp({
      user: session.profile.id,
      op: 'task_complete_step',
      args: { task: task.id, position: step.position, values, photo },
      scope: {
        kind: 'task',
        id: task.id,
        position: step.position,
        title: task.code,
        flag: result.outOfRange.length > 0,
      },
    });
    setBusy(false);
    if (res.error) {
      if (res.error.fields) setServerChecks(res.error.fields);
      return setError(res.error.code);
    }
    haptic(result.outOfRange.length ? 'warning' : 'tap');
    setValues({});
    setServerChecks({});
    setStepStart(now.getTime());
    if (!res.queued) reload();
    if (index === total - 1 && !result.outOfRange.length) router.push(`/m/tasks/${task.id}/done`);
  };
  const setValue = (fieldId: string, v: FormValue) => {
    setValues((prev) => ({ ...prev, [fieldId]: v }));
    setServerChecks((prev) => {
      const next = { ...prev };
      delete next[fieldId];
      return next;
    });
  };

  return (
    <FieldShell
      live
      title={lt(task.title as LocalizedText, locale)}
      back={`/m/tasks/${task.id}`}
      hideNav
      actionBar={
        readOnly ? (
          viewing !== null ? (
            <Button size="field" variant="secondary" fullWidth onClick={() => setViewing(null)}>
              {t('run.backToCurrent')}
            </Button>
          ) : allDone && task.status === 'in_progress' ? (
            <Button
              size="primary"
              fullWidth
              icon={Check}
              disabled={flagged}
              disabledReason={t('run.waitSupervisor')}
              onClick={() => router.push(`/m/tasks/${task.id}/done`)}
            >
              {t('run.finish')}
            </Button>
          ) : null
        ) : step.needs_photo ? (
          <Button
            size="primary"
            fullWidth
            icon={CameraIcon}
            loading={busy || camera.busy}
            disabled={!formComplete || flagged}
            disabledReason={flagged ? t('run.waitSupervisor') : t('run.completeForm')}
            onClick={() =>
              camera.open({
                purpose: 'step',
                step: step.position,
                hint: step.photo_hint ? lt(step.photo_hint as LocalizedText, locale) : title(step),
                onDone: (p) => void complete(p.id),
              })
            }
          >
            {t('run.photoAndComplete')}
          </Button>
        ) : (
          <Button
            size="primary"
            fullWidth
            icon={Check}
            loading={busy}
            disabled={!formComplete || flagged}
            disabledReason={flagged ? t('run.waitSupervisor') : t('run.completeForm')}
            onClick={() => complete(null)}
          >
            {result.outOfRange.length ? t('run.saveAndAlert') : t('run.done')}
          </Button>
        )
      }
    >
      <nav aria-label={t('run.progress')} className="flex flex-col gap-2">
        <p className="text-label font-bold text-text-secondary">
          {t('run.stepOf', { current: index + 1, total })}
        </p>
        <ol className="flex gap-1.5">
          {steps.map((s, i) => (
            <li key={s.id} className="flex-1">
              <button
                type="button"
                disabled={s.status !== 'done' && i !== firstOpen}
                onClick={() => setViewing(i === firstOpen ? null : i)}
                aria-current={i === index ? 'step' : undefined}
                aria-label={`${t('run.stepOf', { current: i + 1, total })}: ${title(s)}`}
                className="flex h-6 w-full items-center"
              >
                <span
                  className={cn(
                    'h-2 w-full rounded-full transition-colors duration-base',
                    s.out_of_range.length
                      ? 'bg-status-blocked'
                      : s.pending
                        ? 'bg-offline-icon'
                        : s.status === 'done'
                          ? 'bg-status-ready'
                          : i === index
                            ? 'bg-primary'
                            : 'bg-border',
                    i === index && 'h-3',
                  )}
                />
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <OfflineNote stale={q.stale} />
      <RejectedOps match={(o) => o.scope.kind === 'task' && o.scope.id === task.id} />
      {flagged && (
        <InlineAlert tone="danger" icon={Flag} title={t('run.flaggedTitle')}>
          {t('run.flaggedBody')}
        </InlineAlert>
      )}
      {rejectedHere && lastRejection && (
        <InlineAlert
          tone="danger"
          icon={CircleAlert}
          title={t('run.rejected', {
            reason: t(`approvals.rejectReasons.${lastRejection.reason as 'unclear'}`),
          })}
        >
          {lastRejection.note}
        </InlineAlert>
      )}

      <div className="flex aspect-video w-full items-center justify-center overflow-hidden rounded-xl bg-primary-subtle text-primary">
        {media?.kind === 'image' ? (
          // eslint-disable-next-line @next/next/no-img-element -- وسائط القالب من تخزين الشركة
          <img
            src={assetUrl(media.path) ?? ''}
            alt={title(step)}
            className="size-full object-cover"
          />
        ) : media?.kind === 'video' ? (
          <video
            src={assetUrl(media.path) ?? ''}
            controls
            playsInline
            className="size-full object-cover"
          />
        ) : (
          <Icon aria-hidden size={88} strokeWidth={1.25} />
        )}
      </div>
      {media?.kind === 'audio' && (
        <audio src={assetUrl(media.path) ?? ''} controls className="w-full" />
      )}

      <section aria-labelledby="step-title" className="flex flex-col gap-4">
        <h2 id="step-title" className="text-h1 font-bold">
          {title(step)}
        </h2>
        {text(step) && <p className="text-body-lg leading-relaxed">{text(step)}</p>}
        <ListenButton text={`${title(step)}. ${text(step)}`} />
        {step.expected_minutes > 0 && (
          <p
            className={cn(
              'inline-flex items-center gap-2 text-label font-semibold tabular-nums',
              over ? 'text-status-checking' : 'text-text-secondary',
            )}
          >
            <Timer aria-hidden size={20} />
            {t('run.expected', { duration: fmt.duration(step.expected_minutes) })}
            {!readOnly && (
              <>
                <span aria-hidden>·</span>
                {t('run.elapsed', { duration: fmt.duration(elapsed) })}
              </>
            )}
          </p>
        )}
        {over && <p className="text-label text-status-checking">{t('run.overTime')}</p>}
      </section>

      {step.form.length > 0 && !readOnly && (
        <Card className="flex flex-col gap-5 p-4">
          {step.form.map((f) => (
            <FormFieldInput
              key={f.id}
              field={f}
              value={values[f.id]}
              check={checks[f.id]}
              onChange={(v) => setValue(f.id, v)}
              onPhoto={(hint) =>
                camera.open({
                  purpose: 'field',
                  step: step.position,
                  hint,
                  onDone: (p) => setValue(f.id, p.id),
                })
              }
              onSignature={async (dataUrl) => {
                if (!dataUrl) return setValue(f.id, null);
                if (!session) return;
                const res = await uploadTaskPhoto({
                  user: session.profile.id,
                  companyId: task.company_id,
                  taskId: task.id,
                  purpose: 'signature',
                  step: step.position,
                  dataUrl,
                  takenAt: new Date().toISOString(),
                });
                if ('error' in res) return setError(res.error);
                setValue(f.id, res.id);
              }}
            />
          ))}
        </Card>
      )}

      {readOnly && step.status === 'done' && (
        <InlineAlert
          tone={step.out_of_range.length ? 'danger' : 'info'}
          icon={step.out_of_range.length ? Flag : Check}
          title={t('run.viewOnly')}
        >
          {step.pending ? (
            <PendingBadge />
          ) : (
            step.done_at && t('run.doneAt', { time: fmt.time(step.done_at) })
          )}
          {step.form
            .filter((f) => f.type === 'number')
            .map((f) => (
              <span key={f.id} className="block">
                {lt(f.label as LocalizedText, locale)}:{' '}
                {String((step.values as Record<string, unknown>)[f.id] ?? '—')} {f.unit ?? ''}
              </span>
            ))}
        </InlineAlert>
      )}

      {(error || camera.error) && (
        <p
          role="alert"
          className="inline-flex items-center gap-2 text-label font-semibold text-status-blocked"
        >
          <CircleAlert aria-hidden size={18} />
          {t(`run.errors.${error ?? camera.error!}`)}
        </p>
      )}

      {/* تعليق على الخطوة الحالية: إشارة @ وصورة وسبب تأخير بضغطة */}
      <Button
        variant="secondary"
        size="field"
        icon={MessageSquareText}
        onClick={() => setCommentOpen(true)}
      >
        {t('comms.comments.commentStep')}
      </Button>
      <Dialog
        open={commentOpen}
        onClose={() => setCommentOpen(false)}
        variant="sheet"
        title={`${t('comms.comments.commentStep')} · ${t('run.stepOf', { current: index + 1, total })}`}
        closeLabel={t('common.close')}
      >
        {commentOpen && (
          <TaskThread task={task} steps={steps} events={events.data ?? []} step={step.position} />
        )}
      </Dialog>

      {camera.element}
    </FieldShell>
  );
}
