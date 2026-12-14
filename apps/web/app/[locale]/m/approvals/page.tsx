'use client';

import { canApprove, levelCount } from '@tick/domain';
import type { Locale } from '@tick/i18n';
import type { Tables } from '@tick/db-types';
import {
  CircleAlert,
  CircleCheck,
  Clock,
  Copy,
  Flag,
  ImageOff,
  Layers,
  TriangleAlert,
  Undo2,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { FieldShell } from '@/components/field/field-shell';
import { Illustration } from '@/components/illustrations';
import { useSession } from '@/components/session-provider';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { ChipGroup, Field, TextArea } from '@/components/ui/forms';
import {
  Avatar,
  Card,
  InlineAlert,
  SectionTitle,
  Skeleton,
  StateMessage,
} from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { cn } from '@/lib/cn';
import { haptic } from '@/lib/haptics';
import { useFmt, useNow } from '@/lib/format';
import {
  rpc,
  sortedSteps,
  usePhotoUrl,
  useTask,
  useTasks,
  type TaskError,
  type TaskRow,
} from '@/lib/tasks';
import { useDb } from '@/lib/use-db';

const REJECT_REASONS = ['unclear', 'incomplete', 'wrong'] as const;

/** الاعتماد (البرومبت §10.7.9) من القاعدة: سلسلة متعددة المستويات، والقراءات خارج النطاق بانتظار المراجعة. */
export default function ApprovalsPage() {
  const t = useTranslations();
  const { session } = useSession();
  const tasks = useTasks('approvals', (q) =>
    (q as unknown as { or: (s: string) => unknown }).or(
      'status.eq.pending_approval,flagged.eq.true',
    ),
  );
  const canApproveAny = useDb<boolean>(
    session?.company?.id ? `can-approve:${session.company.id}` : null,
    (db) => db.rpc('i_can', { perm: 'task.approve' }),
  );
  const membership = session?.memberships.find((m) => m.id === session.claims.membership_id);
  const me = {
    userId: session?.claims.sub ?? '',
    roleId: membership?.role_id ?? '',
    isOwner: session?.claims.app_role === 'owner',
    canApprove: Boolean(canApproveAny.data),
  };
  const pending = (tasks.data ?? []).filter(
    (x) =>
      x.status === 'pending_approval' &&
      canApprove(
        { chain: x.approval_chain, level: x.approval_level, assigneeId: x.assignee_id },
        me,
      ),
  );
  const flagged = (tasks.data ?? []).filter(
    (x) => x.flagged && x.status === 'in_progress' && me.canApprove,
  );
  const [selected, setSelected] = useState<string | null>(null);
  const current =
    [...flagged, ...pending].find((x) => x.id === selected) ?? flagged[0] ?? pending[0];

  return (
    <FieldShell live title={t('nav.approvals')} wide>
      {!tasks.data ? (
        <Skeleton className="h-96 rounded-xl" />
      ) : pending.length + flagged.length === 0 ? (
        <StateMessage
          illustration={<Illustration name="empty-approvals" />}
          title={t('approvals.empty')}
          body={t('approvals.emptyBody')}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-[minmax(0,20rem)_1fr]">
          <div className="flex flex-col gap-4 max-md:hidden">
            {flagged.length > 0 && (
              <section className="flex flex-col gap-2" aria-labelledby="flagged">
                <SectionTitle id="flagged" count={flagged.length}>
                  <span className="text-status-blocked">{t('approvals.flaggedTitle')}</span>
                </SectionTitle>
                <ul className="flex flex-col gap-2">
                  {flagged.map((task) => (
                    <li key={task.id}>
                      <ListItem
                        task={task}
                        active={task.id === current?.id}
                        onSelect={() => setSelected(task.id)}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {pending.length > 0 && (
              <section className="flex flex-col gap-2" aria-labelledby="pending">
                <SectionTitle id="pending" count={pending.length}>
                  {t('approvals.pendingTitle')}
                </SectionTitle>
                <ul className="flex flex-col gap-2">
                  {pending.map((task) => (
                    <li key={task.id}>
                      <ListItem
                        task={task}
                        active={task.id === current?.id}
                        onSelect={() => setSelected(task.id)}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
          {current &&
            (current.status === 'pending_approval' ? (
              <ApprovalDetail key={current.id} id={current.id} onDone={tasks.reload} />
            ) : (
              <FlagDetail key={current.id} id={current.id} onDone={tasks.reload} />
            ))}
        </div>
      )}
    </FieldShell>
  );
}

function ListItem({
  task,
  active,
  onSelect,
}: {
  task: TaskRow;
  active: boolean;
  onSelect: () => void;
}) {
  const locale = useLocale() as Locale;
  const t = useTranslations();
  const fmt = useFmt();
  const now = useNow();
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={active ? 'true' : undefined}
      className={cn(
        'flex w-full flex-col gap-1 rounded-xl border p-3 text-start',
        active ? 'border-primary bg-primary-subtle' : 'border-border bg-surface',
      )}
    >
      <span className="text-body font-semibold">{lt(task.title as LocalizedText, locale)}</span>
      <span className="text-caption text-text-secondary">
        {task.assignee && lt(task.assignee.full_name as LocalizedText, locale)}
        {task.submitted_at && ` · ${fmt.ago(task.submitted_at, now)}`}
        {task.status === 'pending_approval' &&
          levelCount(task.approval_chain) > 1 &&
          ` · ${t('approvals.level', { level: task.approval_level, total: levelCount(task.approval_chain) })}`}
      </span>
    </button>
  );
}

function ApprovalDetail({ id, onDone }: { id: string; onDone: () => void }) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const now = useNow();
  const { task: q } = useTask(id);
  const task = q.data;
  const photos = useDb<Tables<'task_photos'>[]>(`task-photos:${id}`, (db) =>
    db.from('task_photos').select('*').eq('task_id', id).order('created_at'),
  );
  const final = [...(photos.data ?? [])].reverse().find((p) => p.purpose === 'final');
  const url = usePhotoUrl(final?.id);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [step, setStep] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TaskError | null>(null);
  const noteId = useId();

  if (!task) return <Skeleton className="h-96 rounded-xl" />;
  const steps = sortedSteps(task);
  const lastStep = steps[steps.length - 1];
  const returnTo = step ?? steps.length - 1;
  const lateSubmit = task.submitted_at && new Date(task.submitted_at) > new Date(task.due_at);
  const duplicates = (photos.data ?? []).filter((p) => p.duplicate_of && p.purpose !== 'signature');
  const outOfRange = steps.filter((s) => s.out_of_range.length);
  const levels = levelCount(task.approval_chain);
  const act = async (fn: () => Promise<{ error: { code: TaskError } | null }>) => {
    setBusy(true);
    setError(null);
    const res = await fn();
    setBusy(false);
    if (res.error) return setError(res.error.code);
    onDone();
  };

  return (
    <article className="flex flex-col gap-4">
      <figure className="relative flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 overflow-hidden rounded-xl bg-primary-subtle text-primary">
        {url.data ? (
          // eslint-disable-next-line @next/next/no-img-element -- صورة المهمة برابط مؤقت من المخزن الخاص
          <img src={url.data} alt={t('done.finalPhoto')} className="size-full object-cover" />
        ) : (
          <ImageOff aria-hidden size={56} />
        )}
        <figcaption className="absolute inset-x-0 bottom-0 bg-text/60 px-4 py-2 text-caption font-semibold text-on-primary">
          {task.submitted_at && `${fmt.dateLong(task.submitted_at)} ${fmt.time(task.submitted_at)}`}{' '}
          · {task.code}
          {lastStep && ` · ${lt(lastStep.title as LocalizedText, locale)}`}
        </figcaption>
      </figure>

      <div className="flex flex-col gap-1">
        <h2 className="text-h2 font-bold">{lt(task.title as LocalizedText, locale)}</h2>
        {levels > 1 && (
          <p className="inline-flex items-center gap-1.5 text-label font-semibold text-primary">
            <Layers aria-hidden size={18} />
            {t('approvals.level', { level: task.approval_level, total: levels })}
          </p>
        )}
      </div>

      <Card className="flex items-center gap-3 p-4">
        {task.assignee && (
          <Avatar name={lt(task.assignee.full_name as LocalizedText, locale)} size={44} />
        )}
        <div className="flex flex-1 flex-col">
          <span className="text-body font-semibold">
            {task.assignee && lt(task.assignee.full_name as LocalizedText, locale)}
          </span>
          <span className="inline-flex items-center gap-1.5 text-caption text-text-secondary">
            <Clock aria-hidden size={16} />
            {task.submitted_at && fmt.ago(task.submitted_at, now)}
          </span>
        </div>
      </Card>

      {duplicates.length > 0 && (
        <InlineAlert tone="warning" icon={Copy} title={t('approvals.flags.duplicate')}>
          {t('approvals.flags.duplicateBody', { count: duplicates.length })}
        </InlineAlert>
      )}
      {outOfRange.length > 0 && (
        <InlineAlert tone="warning" icon={Flag} title={t('approvals.flags.outOfRange')}>
          {outOfRange.map((s) => lt(s.title as LocalizedText, locale)).join('، ')}
        </InlineAlert>
      )}
      {lateSubmit && (
        <InlineAlert tone="warning" icon={TriangleAlert} title={t('approvals.flags.lateSubmit')}>
          {t('approvals.flags.lateSubmitBody', { due: fmt.time(task.due_at) })}
        </InlineAlert>
      )}
      {error && (
        <p
          role="alert"
          className="inline-flex items-center gap-2 text-label font-semibold text-status-blocked"
        >
          <CircleAlert aria-hidden size={18} />
          {t(`run.errors.${error}`)}
        </p>
      )}

      <div className="flex flex-col gap-2 pt-2">
        <Button
          size="primary"
          fullWidth
          icon={CircleCheck}
          loading={busy}
          onClick={() =>
            act(async () => {
              const res = await rpc('task_approve', { p_task: task.id });
              if (!res.error) haptic('success');
              return res;
            })
          }
        >
          {task.approval_level < levels ? t('approvals.approveLevel') : t('approvals.approve')}
        </Button>
        <Button
          size="field"
          variant="secondary"
          fullWidth
          icon={Undo2}
          onClick={() => setRejecting(true)}
        >
          {t('approvals.reject')}
        </Button>
      </div>

      <Dialog
        open={rejecting}
        onClose={() => setRejecting(false)}
        variant="sheet"
        title={t('approvals.rejectTitle')}
        description={t('approvals.rejectBody')}
        closeLabel={t('common.close')}
        footer={
          <Button
            variant="danger"
            size="field"
            fullWidth
            loading={busy}
            disabled={!reason.length || note.trim().length < 3}
            disabledReason={t('override.needReason')}
            onClick={() =>
              act(async () => {
                const res = await rpc('task_reject', {
                  p_task: task.id,
                  p_reason: reason[0],
                  p_step: steps[returnTo]!.position,
                  p_note: note.trim(),
                });
                if (!res.error) setRejecting(false);
                return res;
              })
            }
          >
            {t('approvals.sendReject')}
          </Button>
        }
      >
        <div className="flex flex-col gap-5">
          <fieldset>
            <legend className="pb-2 text-label font-semibold">{t('override.reason')}</legend>
            <ChipGroup
              label={t('override.reason')}
              value={reason}
              onChange={setReason}
              options={REJECT_REASONS.map((r) => ({
                value: r,
                label: t(`approvals.rejectReasons.${r}`),
              }))}
            />
          </fieldset>
          <fieldset className="flex flex-col gap-2">
            <legend className="pb-2 text-label font-semibold">{t('approvals.returnTo')}</legend>
            {steps.map((s, i) => (
              <label
                key={s.id}
                className={cn(
                  'flex min-h-touch-min cursor-pointer items-center gap-3 rounded-lg border px-3',
                  returnTo === i ? 'border-primary bg-primary-subtle' : 'border-border',
                )}
              >
                <input
                  type="radio"
                  name="step"
                  checked={returnTo === i}
                  onChange={() => setStep(i)}
                  className="size-5 accent-primary"
                />
                <span className="text-body">
                  {i + 1}. {lt(s.title as LocalizedText, locale)}
                </span>
              </label>
            ))}
          </fieldset>
          <Field htmlFor={noteId} label={t('override.note')}>
            <TextArea
              id={noteId}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('approvals.notePlaceholder')}
            />
          </Field>
        </div>
      </Dialog>
    </article>
  );
}

/** قراءة خارج النطاق: المشرف يراجعها ويسمح بالمتابعة بملاحظة إلزامية (أو يلغي المهمة من اللوحة). */
function FlagDetail({ id, onDone }: { id: string; onDone: () => void }) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const { task: q } = useTask(id);
  const task = q.data;
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TaskError | null>(null);
  const noteId = useId();
  if (!task) return <Skeleton className="h-64 rounded-xl" />;
  const steps = sortedSteps(task).filter((s) => s.out_of_range.length);

  return (
    <article className="flex flex-col gap-4">
      <InlineAlert tone="danger" icon={Flag} title={t('approvals.flaggedTitle')}>
        {t('approvals.flaggedBody')}
      </InlineAlert>
      <h2 className="text-h2 font-bold">{lt(task.title as LocalizedText, locale)}</h2>
      <Card className="flex flex-col gap-2 p-4">
        {steps.map((s) =>
          s.form
            .filter((f) => s.out_of_range.includes(f.id))
            .map((f) => (
              <p
                key={`${s.id}-${f.id}`}
                className="flex items-center justify-between gap-3 text-body"
              >
                <span>
                  {lt(s.title as LocalizedText, locale)} · {lt(f.label as LocalizedText, locale)}
                </span>
                <span className="font-bold tabular-nums text-status-blocked">
                  {String((s.values as Record<string, unknown>)[f.id])} {f.unit ?? ''}
                  <span className="block text-caption font-normal text-text-secondary">
                    {f.min !== undefined && f.max !== undefined
                      ? t('run.rangeAllowed', { min: f.min, max: f.max, unit: f.unit ?? '' })
                      : f.min !== undefined
                        ? t('run.minAllowed', { min: f.min, unit: f.unit ?? '' })
                        : t('run.maxAllowed', { max: f.max ?? '', unit: f.unit ?? '' })}
                  </span>
                </span>
              </p>
            )),
        )}
      </Card>
      <Field htmlFor={noteId} label={t('approvals.clearNote')}>
        <TextArea
          id={noteId}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t('approvals.clearNotePlaceholder')}
        />
      </Field>
      {error && (
        <p role="alert" className="text-label font-semibold text-status-blocked">
          {t(`run.errors.${error}`)}
        </p>
      )}
      <Button
        size="primary"
        fullWidth
        icon={CircleCheck}
        loading={busy}
        disabled={note.trim().length < 3}
        disabledReason={t('override.needReason')}
        onClick={async () => {
          setBusy(true);
          const { error: e } = await rpc('task_clear_flag', {
            p_task: task.id,
            p_note: note.trim(),
          });
          setBusy(false);
          if (e) return setError(e.code);
          onDone();
        }}
      >
        {t('approvals.clearFlag')}
      </Button>
    </article>
  );
}
