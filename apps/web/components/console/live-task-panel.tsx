'use client';

import { levelCount, type ItemState } from '@tick/domain';
import type { Locale } from '@tick/i18n';
import type { Tables } from '@tick/db-types';
import { Ban, Camera, CheckCircle2, Circle, Copy, Flag, UserRoundCog } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { TaskThread } from '@/components/comms/task-thread';
import { LiveRequirementRow, outcomeOf } from '@/components/field/live-task';
import { StatusBadge } from '@/components/status-badge';
import { badgeFor } from '@/components/status';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { ChipGroup, Field, TextArea } from '@/components/ui/forms';
import { InlineAlert, KeyValue, Skeleton } from '@/components/ui/primitives';
import { ReadinessRing } from '@/components/ui/readiness-ring';
import { lt, type LocalizedText } from '@/demo/types';
import { useFmt } from '@/lib/format';
import { categoryIcon, type Category } from '@/lib/inventory';
import {
  PRE_START,
  rpc,
  sortedSteps,
  usePhotoUrl,
  useTask,
  useUnitNames,
  type TaskError,
} from '@/lib/tasks';
import { useDb } from '@/lib/use-db';
import { SidePanel } from './side-panel';

const CANCEL_REASONS = ['not_needed', 'duplicate', 'rescheduled', 'other'] as const;

function PhotoThumb({ id }: { id: string }) {
  const url = usePhotoUrl(id);
  return url.data ? (
    // eslint-disable-next-line @next/next/no-img-element -- صورة خاصة برابط مؤقت
    <img src={url.data} alt="" className="aspect-square w-full rounded-lg object-cover" />
  ) : (
    <Skeleton className="aspect-square w-full rounded-lg" />
  );
}

/** لوح المهمة (البرومبت §10.8.2) من القاعدة: نظرة، الجاهزية، الخطوات والصور، الخط الزمني؛ والإلغاء وإعادة الإسناد. */
export function LiveTaskPanel({
  id,
  members,
  roles,
  categories,
  canManage,
  onClose,
  onChanged,
}: {
  id: string | null;
  members: Array<{ user_id: string; site_id: string; name: string }>;
  roles: Array<{ id: string; name: string }>;
  categories: Category[] | null;
  canManage: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const unitLabel = useUnitNames();
  const { task: q, events, reload } = useTask(id);
  const task = q.data;
  const photos = useDb<Tables<'task_photos'>[]>(id && `task-photos:${id}:${task?.status}`, (db) =>
    db.from('task_photos').select('*').eq('task_id', id!).order('created_at'),
  );
  const [dialog, setDialog] = useState<'cancel' | 'reassign' | null>(null);
  const [reason, setReason] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [who, setWho] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TaskError | null>(null);

  if (!id) return null;
  const close = () => {
    setDialog(null);
    setReason([]);
    setNote('');
    setError(null);
  };
  const act = async (fn: string, args: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    const res = await rpc(fn, args);
    setBusy(false);
    if (res.error) return setError(res.error.code);
    close();
    reload();
    onChanged();
  };
  const states = (task?.task_requirements ?? []).map((r) => r.state as ItemState);
  const active = task ? PRE_START.includes(task.status) : false;
  const canCancel = task && !['completed', 'cancelled'].includes(task.status);
  const canReassign = task && [...PRE_START, 'in_progress'].includes(task.status);

  return (
    <>
      <SidePanel
        open
        onClose={onClose}
        title={task ? lt(task.title as LocalizedText, locale) : ''}
        subtitle={
          task && (
            <span className="flex flex-wrap items-center gap-2">
              <StatusBadge status={badgeFor(task.status)} />
              <span className="text-label tabular-nums text-text-secondary">{task.code}</span>
              {task.flagged && (
                <span className="inline-flex items-center gap-1 text-label font-semibold text-status-blocked">
                  <Flag aria-hidden size={16} />
                  {t('run.flagged')}
                </span>
              )}
            </span>
          )
        }
        tabs={
          task
            ? [
                {
                  id: 'overview',
                  label: t('console.panel.overview'),
                  content: (
                    <div className="flex flex-col gap-5">
                      <div className="flex items-center gap-4">
                        <ReadinessRing
                          size="md"
                          states={active ? states : []}
                          outcome={active ? outcomeOf(states) : 'ready'}
                          label={t('readiness.ringA11y', {
                            met: states.filter((s) => s === 'met').length,
                            total: states.length,
                          })}
                        />
                        <dl className="grid flex-1 grid-cols-2 gap-3">
                          <KeyValue
                            label={t('console.panel.dueAt')}
                            value={`${fmt.date(task.due_at)} ${fmt.time(task.due_at)}`}
                          />
                          <KeyValue
                            label={t('readiness.assignee')}
                            value={
                              task.assignee
                                ? lt(task.assignee.full_name as LocalizedText, locale)
                                : t('tasks.groupTask')
                            }
                          />
                          <KeyValue
                            label={t('console.panel.size')}
                            value={`${fmt.number(Number(task.size))} ${lt(task.template_versions.size_unit as LocalizedText, locale)}`}
                          />
                          <KeyValue
                            label={t('console.panel.template')}
                            value={`${lt(task.template_versions.templates.name as LocalizedText, locale)} · ${t('console.templates.versionShort', { version: task.template_versions.version })}`}
                          />
                          {task.status === 'pending_approval' &&
                            levelCount(task.approval_chain) > 1 && (
                              <KeyValue
                                label={t('console.panel.approval')}
                                value={t('approvals.level', {
                                  level: task.approval_level,
                                  total: levelCount(task.approval_chain),
                                })}
                              />
                            )}
                        </dl>
                      </div>
                      {canManage && (
                        <div className="flex flex-wrap gap-2">
                          {canReassign && (
                            <Button
                              size="console"
                              variant="secondary"
                              icon={UserRoundCog}
                              onClick={() => setDialog('reassign')}
                            >
                              {t('console.panel.reassign')}
                            </Button>
                          )}
                          {canCancel && (
                            <Button
                              size="console"
                              variant="ghost"
                              icon={Ban}
                              onClick={() => setDialog('cancel')}
                            >
                              {t('console.panel.cancel')}
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  ),
                },
                {
                  id: 'readiness',
                  label: t('readiness.title'),
                  content: (
                    <ul className="divide-y divide-border">
                      {task.task_requirements.length === 0 && (
                        <li className="py-2 text-label text-text-secondary">
                          {t('console.panel.noRequirements')}
                        </li>
                      )}
                      {task.task_requirements.map((r) => (
                        <LiveRequirementRow
                          key={r.id}
                          req={r}
                          unit={unitLabel(r.items?.unit_id)}
                          categoryIcon={
                            r.items ? categoryIcon(categories, r.items.category_id) : undefined
                          }
                        />
                      ))}
                    </ul>
                  ),
                },
                {
                  id: 'steps',
                  label: t('console.panel.steps'),
                  content: (
                    <ol className="flex flex-col gap-3">
                      {sortedSteps(task).map((s, i) => {
                        const stepPhotos = (photos.data ?? []).filter(
                          (p) => p.step_position === s.position && p.purpose !== 'signature',
                        );
                        return (
                          <li
                            key={s.id}
                            className="flex flex-col gap-2 rounded-lg border border-border p-3"
                          >
                            <span className="flex items-center gap-2">
                              {s.status === 'done' ? (
                                <CheckCircle2 aria-hidden size={18} className="text-status-ready" />
                              ) : (
                                <Circle aria-hidden size={18} className="text-text-tertiary" />
                              )}
                              <span className="flex-1 text-label font-semibold">
                                {i + 1}. {lt(s.title as LocalizedText, locale)}
                              </span>
                              {s.out_of_range.length > 0 && (
                                <Flag
                                  aria-label={t('run.flaggedTitle')}
                                  size={16}
                                  className="text-status-blocked"
                                />
                              )}
                              {s.done_at && (
                                <span className="text-caption tabular-nums text-text-secondary">
                                  {fmt.time(s.done_at)}
                                </span>
                              )}
                            </span>
                            {s.status === 'done' &&
                              s.form
                                .filter((f) => ['number', 'text', 'select', 'qr'].includes(f.type))
                                .map((f) => {
                                  const v = (s.values as Record<string, unknown>)[f.id];
                                  const shown =
                                    f.type === 'select'
                                      ? lt(
                                          (f.options?.find((o) => o.id === v)?.label ?? {
                                            ar: String(v ?? '—'),
                                          }) as LocalizedText,
                                          locale,
                                        )
                                      : String(v ?? '—');
                                  return (
                                    <span
                                      key={f.id}
                                      className={
                                        s.out_of_range.includes(f.id)
                                          ? 'text-caption font-semibold text-status-blocked'
                                          : 'text-caption text-text-secondary'
                                      }
                                    >
                                      {lt(f.label as LocalizedText, locale)}: {shown}{' '}
                                      {f.type === 'number' ? (f.unit ?? '') : ''}
                                    </span>
                                  );
                                })}
                            {stepPhotos.length > 0 && (
                              <div className="grid grid-cols-3 gap-2">
                                {stepPhotos.map((p) => (
                                  <div key={p.id} className="relative">
                                    <PhotoThumb id={p.id} />
                                    {p.duplicate_of && (
                                      <span className="absolute inset-x-1 bottom-1 inline-flex items-center justify-center gap-1 rounded bg-badge-checking-bg px-1 text-caption font-semibold text-badge-checking-fg">
                                        <Copy aria-hidden size={12} />
                                        {t('approvals.flags.duplicate')}
                                      </span>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </li>
                        );
                      })}
                      {(photos.data ?? []).filter((p) => p.purpose === 'final').length > 0 && (
                        <li className="flex flex-col gap-2 rounded-lg border border-border p-3">
                          <span className="inline-flex items-center gap-2 text-label font-semibold">
                            <Camera aria-hidden size={18} className="text-primary" />
                            {t('done.finalPhoto')}
                          </span>
                          <div className="grid grid-cols-3 gap-2">
                            {(photos.data ?? [])
                              .filter((p) => p.purpose === 'final')
                              .map((p) => (
                                <PhotoThumb key={p.id} id={p.id} />
                              ))}
                          </div>
                        </li>
                      )}
                    </ol>
                  ),
                },
                {
                  id: 'timeline',
                  label: t('console.panel.timeline'),
                  content: (
                    <TaskThread
                      task={task}
                      steps={[...task.task_steps].sort((a, b) => a.position - b.position)}
                      events={events.data ?? []}
                    />
                  ),
                },
              ]
            : undefined
        }
      >
        {!task && <Skeleton className="h-64 rounded-lg" />}
      </SidePanel>
      <Dialog
        open={dialog !== null}
        onClose={close}
        title={dialog === 'cancel' ? t('console.panel.cancelTitle') : t('console.panel.reassign')}
        closeLabel={t('common.close')}
        footer={
          <div className="flex w-full flex-col gap-2">
            {error && (
              <p role="alert" className="text-label font-semibold text-status-blocked">
                {t(`run.errors.${error}`)}
              </p>
            )}
            {dialog === 'cancel' ? (
              <Button
                size="console"
                variant="danger"
                fullWidth
                loading={busy}
                disabled={!reason.length}
                onClick={() =>
                  act('task_cancel', { p_task: id, p_reason: reason[0], p_note: note || null })
                }
              >
                {t('console.panel.cancel')}
              </Button>
            ) : (
              <Button
                size="console"
                fullWidth
                loading={busy}
                disabled={!who}
                onClick={() =>
                  act(
                    'task_reassign',
                    who.startsWith('role:')
                      ? { p_task: id, p_role: who.slice(5), p_note: note || null }
                      : { p_task: id, p_assignee: who, p_note: note || null },
                  )
                }
              >
                {t('console.panel.reassign')}
              </Button>
            )}
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          {dialog === 'cancel' && (
            <ChipGroup
              label={t('override.reason')}
              value={reason}
              onChange={setReason}
              options={CANCEL_REASONS.map((r) => ({
                value: r,
                label: t(`console.panel.cancelReasons.${r}`),
              }))}
            />
          )}
          {dialog === 'reassign' && task && (
            <Field htmlFor="re-who" label={t('readiness.assignee')}>
              <select
                id="re-who"
                value={who}
                onChange={(e) => setWho(e.target.value)}
                className="min-h-touch-console rounded-lg border border-border-input bg-surface px-3"
              >
                <option value="">—</option>
                {members
                  .filter((m) => m.site_id === task.site_id)
                  .map((m) => (
                    <option key={m.user_id} value={m.user_id}>
                      {m.name}
                    </option>
                  ))}
                {roles.map((r) => (
                  <option key={r.id} value={`role:${r.id}`}>
                    {t('console.tasks.groupOf', { role: r.name })}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field htmlFor="panel-note" label={t('override.note')}>
            <TextArea id="panel-note" value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          {dialog === 'cancel' && task?.status === 'in_progress' && (
            <InlineAlert tone="warning" icon={Ban} title={t('console.panel.cancelInProgress')} />
          )}
        </div>
      </Dialog>
    </>
  );
}
