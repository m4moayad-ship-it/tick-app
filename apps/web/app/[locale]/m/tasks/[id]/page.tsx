'use client';

import type { ItemState, RequirementGroup } from '@tick/domain';
import type { Locale } from '@tick/i18n';
import type { Tables } from '@tick/db-types';
import {
  Camera as CameraIcon,
  CircleAlert,
  CircleCheck,
  Clock,
  FileBadge,
  Hourglass,
  Lightbulb,
  MessageCircle,
  OctagonX,
  Play,
  RefreshCw,
  Repeat,
  ShieldAlert,
  UserRoundCog,
  WifiOff,
  X,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { TaskThread } from '@/components/comms/task-thread';
import { RejectedOps } from '@/components/field/sync-bits';
import { FieldShell, HOME_BY_ROLE } from '@/components/field/field-shell';
import { LiveRequirementRow, outcomeOf, useTaskCamera } from '@/components/field/live-task';
import { OverrideDialog } from '@/components/field/override-dialog';
import { useSession } from '@/components/session-provider';
import { StatusBadge } from '@/components/status-badge';
import { badgeFor } from '@/components/status';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, TextInput } from '@/components/ui/forms';
import { HoldButton } from '@/components/ui/hold-button';
import { Avatar, Card, InlineAlert, Skeleton } from '@/components/ui/primitives';
import { ReadinessRing } from '@/components/ui/readiness-ring';
import { useOnline } from '@/components/use-online';
import { lt, type LocalizedText, type Role } from '@/demo/types';
import { useRouter } from '@/i18n/navigation';
import { haptic } from '@/lib/haptics';
import { useFmt, useNow } from '@/lib/format';
import { categoryIcon, useUnitLabel, type Category, type Unit } from '@/lib/inventory';
import { PRE_START, rpc, useTask, useTaskRealtime, type TaskError } from '@/lib/tasks';
import { useDb } from '@/lib/use-db';

const GROUP: Record<string, RequirementGroup> = {
  material: 'materials',
  asset: 'tools',
  condition_photo: 'cleanliness',
  person_qualification: 'person',
  permit: 'site',
  site_check: 'site',
  predecessor: 'site',
};
const GROUPS: RequirementGroup[] = ['materials', 'tools', 'cleanliness', 'person', 'site'];
type Sheet =
  | { kind: 'swap'; req: string; assetKind: string }
  | { kind: 'permit'; req: string }
  | { kind: 'reassign'; docType: string }
  | null;
const TIP_KEY = 'tick:tip:readiness';

/** الجاهزية (البرومبت §10.7.4) من القاعدة: الحلقة، المتطلبات بالمجموعات، الصورة، الفحص، والبدء المطوّل. */
export default function ReadinessPage() {
  const { id } = useParams<{ id: string }>();
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const now = useNow(10_000);
  const fmt = useFmt();
  const online = useOnline();
  const router = useRouter();
  const { session } = useSession();
  const { task: q, events, reload } = useTask(id);
  const task = q.data;
  const co = session?.company?.id ?? null;
  const units = useDb<Unit[]>(co && `units:${co}`, (db) =>
    db.from('units').select('*').eq('company_id', co!),
  );
  const cats = useDb<Category[]>(co && `cats:${co}`, (db) =>
    db.from('item_categories').select('*').eq('company_id', co!),
  );
  const site = useDb<Pick<Tables<'sites'>, 'name'>>(task && `site-name:${task.site_id}`, (db) =>
    db.from('sites').select('name').eq('id', task!.site_id).single(),
  );
  const canApprove = useDb<boolean>(co && `can-approve:${co}`, (db) =>
    db.rpc('i_can', { perm: 'task.approve' }),
  );
  const predecessors = useDb<Pick<Tables<'tasks'>, 'id' | 'title'>[]>(
    task && `pre:${task.id}`,
    (db) =>
      db
        .from('tasks')
        .select('id, title')
        .in(
          'id',
          task!.task_requirements
            .map((r) => r.predecessor_task_id)
            .filter((x): x is string => Boolean(x)),
        ),
  );
  const unitLabel = useUnitLabel(units.data);
  const camera = useTaskCamera(
    task ?? null,
    site.data ? lt(site.data.name as LocalizedText, locale) : '',
  );
  const [error, setError] = useState<TaskError | null>(null);
  const [busy, setBusy] = useState(false);
  const [tip, setTip] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [permit, setPermit] = useState({ ref: '', until: '' });
  const opened = useRef(false);
  const canOverride = useDb<boolean>(co && `can-override:${co}`, (db) =>
    db.rpc('i_can', { perm: 'readiness.override' }),
  );
  const shortages = useDb<Tables<'shortage_requests'>[]>(
    task && `shortages:${task.id}:${task.status}`,
    (db) =>
      db.from('shortage_requests').select('*').eq('task_id', task!.id).neq('status', 'resolved'),
  );
  const siteAssets = useDb<Tables<'assets'>[]>(
    sheet?.kind === 'swap' && task ? `site-assets:${task.site_id}:${sheet.assetKind}` : null,
    (db) =>
      db.from('assets').select('*').eq('site_id', task!.site_id).eq('active', true).order('code'),
  );
  const qualified = useDb<
    Array<{ user_id: string; profiles: { full_name: unknown }; expires_at: string | null }>
  >(
    sheet?.kind === 'reassign' && task ? `qualified:${task.site_id}:${sheet.docType}` : null,
    async (db) => {
      const today = new Date().toISOString().slice(0, 10);
      const { data: docs, error } = await db
        .from('person_documents')
        .select('user_id, expires_at')
        .eq('doc_type_id', (sheet as { docType: string }).docType)
        .or(`expires_at.is.null,expires_at.gte.${today}`);
      if (error) return { data: null, error };
      const { data: members, error: e2 } = await db
        .from('memberships')
        .select('user_id, profiles(full_name)')
        .eq('site_id', task!.site_id)
        .eq('active', true)
        .in(
          'user_id',
          (docs ?? []).map((d) => d.user_id),
        );
      return {
        data: (members ?? []).map((m) => ({
          ...(m as unknown as { user_id: string; profiles: { full_name: unknown } }),
          expires_at: docs?.find((d) => d.user_id === m.user_id)?.expires_at ?? null,
        })),
        error: e2,
      };
    },
  );
  // الحلقة تمتلئ لحظياً: أي تغيير في المهمة أو متطلباتها (صرف المستودع، تأكيد المشرف) يعيد التحميل
  useTaskRealtime(task?.id, () => {
    reload();
    shortages.reload();
  });

  // فتح المهمة يبدأ فحص الجاهزية (new ← checking)
  useEffect(() => {
    if (task?.status === 'new' && !opened.current) {
      opened.current = true;
      void rpc('task_check', { p_task: task.id }).then(reload);
    }
  }, [task?.status, task?.id, reload]);

  useEffect(() => {
    try {
      const h = setTimeout(() => setTip(!localStorage.getItem(TIP_KEY)), 0);
      return () => clearTimeout(h);
    } catch {
      return undefined;
    }
  }, []);

  const states = (task?.task_requirements ?? []).map((r) => r.state as ItemState);
  const outcome = outcomeOf(states);
  const [prevOutcome, setPrevOutcome] = useState(outcome);
  if (task && outcome !== prevOutcome) {
    setPrevOutcome(outcome);
    if (outcome === 'ready') haptic('success');
    if (outcome === 'blocked') haptic('warning');
  }

  const role = session?.claims.app_role as Role | undefined;
  const back = HOME_BY_ROLE[role ?? 'worker'] ?? '/m/tasks';
  if (q.loading && !task) {
    return (
      <FieldShell live title={t('readiness.title')} back={back} hideNav>
        <Skeleton className="mx-auto size-40 rounded-full" />
        <Skeleton className="h-48 rounded-xl" />
      </FieldShell>
    );
  }
  if (!task) {
    return (
      <FieldShell live title={t('readiness.title')} back={back}>
        <p className="text-body text-text-secondary">{t('errors.notFound')}</p>
      </FieldShell>
    );
  }

  const membership = session?.memberships.find((m) => m.id === session.claims.membership_id);
  const isDoer =
    task.assignee_id === session?.claims.sub ||
    (!task.assignee_id &&
      task.assignee_role_id === membership?.role_id &&
      task.site_id === membership?.site_id);
  const active = PRE_START.includes(task.status);
  const met = states.filter((s) => s === 'met').length;
  const statusKey =
    task.status === 'ready' ? 'ready' : task.status === 'blocked' ? 'blocked' : 'checking';
  const act = async (fn: () => Promise<{ error: { code: TaskError } | null }>) => {
    setBusy(true);
    setError(null);
    const res = await fn();
    setBusy(false);
    if (res.error) setError(res.error.code);
    reload();
  };

  const actionBar = !active ? (
    task.status === 'in_progress' && isDoer ? (
      <Button
        size="primary"
        fullWidth
        icon={Play}
        onClick={() => router.push(`/m/tasks/${task.id}/run`)}
      >
        {t('tasks.continue')}
      </Button>
    ) : null
  ) : task.status === 'ready' ? (
    <HoldButton
      label={t('readiness.holdToStart')}
      icon={Play}
      hint={t('readiness.holdHint')}
      disabled={!online || !isDoer || busy}
      disabledReason={!online ? t('readiness.needsConnection') : t('readiness.notYours')}
      onConfirm={() =>
        act(async () => {
          const res = await rpc('task_start', { p_task: task.id });
          if (!res.error) router.push(`/m/tasks/${task.id}/run`);
          return res;
        })
      }
      confirm={{
        title: t('readiness.startConfirmTitle'),
        body: t('readiness.startConfirmBody'),
        confirmLabel: t('readiness.start'),
        cancelLabel: t('common.cancel'),
        closeLabel: t('common.close'),
      }}
    />
  ) : (
    <div className="flex flex-col gap-2">
      <Button
        size="primary"
        fullWidth
        disabled
        icon={task.status === 'blocked' ? Hourglass : Clock}
        disabledReason={
          task.status === 'blocked' ? t('readiness.blockedReason') : t('readiness.checkingReason')
        }
      >
        {task.status === 'blocked' ? t('readiness.waitingResolution') : t('readiness.finishChecks')}
      </Button>
      {task.status === 'blocked' && canOverride.data && (
        <Button
          size="field"
          variant="secondary"
          fullWidth
          icon={ShieldAlert}
          disabled={!online}
          disabledReason={t('readiness.needsConnection')}
          onClick={() => setOverrideOpen(true)}
        >
          {t('readiness.override')}
        </Button>
      )}
      <Button
        size="field"
        variant="ghost"
        fullWidth
        icon={RefreshCw}
        loading={busy}
        disabled={!online}
        onClick={() => act(() => rpc('task_check', { p_task: task.id }))}
      >
        {t('readiness.recheck')}
      </Button>
    </div>
  );
  const missing = task.task_requirements
    .filter((r) => r.state === 'missing')
    .map((r) => ({
      id: r.id,
      label:
        r.kind === 'material' && r.items
          ? `${lt(r.items.name as LocalizedText, locale)} — ${fmt.number(Number(r.shortage ?? 0))} ${unitLabel(r.items.unit_id)}`
          : r.kind === 'asset' && r.assets
            ? `${lt(r.assets.name as LocalizedText, locale)} — ${t(`reasons.${r.reason as 'broken'}`)}`
            : r.kind === 'person_qualification' && r.document_types
              ? `${lt(r.document_types.name as LocalizedText, locale)} — ${t(`reasons.${r.reason as 'document_expired'}`)}`
              : r.label
                ? lt(r.label as LocalizedText, locale)
                : t(`reasons.${r.reason as 'permit_missing'}`),
    }));

  return (
    <FieldShell
      live
      title={task.code}
      back={back}
      actionBar={actionBar}
      hideNav
      trailing={
        <button
          type="button"
          aria-label={t('chat.taskChat')}
          onClick={async () => {
            const res = await rpc<string>('chat_task_conversation', { p_task: task.id });
            if (res.data) router.push(`/m/chat/${res.data}`);
          }}
          className="inline-flex size-touch-min items-center justify-center rounded-full text-text-secondary hover:bg-bg"
        >
          <MessageCircle aria-hidden size={22} />
        </button>
      }
    >
      <section
        aria-labelledby="task-title"
        className="flex flex-col items-center gap-4 pt-2 text-center"
      >
        <ReadinessRing
          size="lg"
          states={states}
          outcome={active ? outcome : 'ready'}
          label={t('readiness.ringA11y', { met, total: states.length })}
        >
          <span className="text-display font-bold tabular-nums">
            {met}/{states.length}
          </span>
          <span className="text-caption font-semibold text-text-secondary">
            {t('readiness.ringCaption')}
          </span>
        </ReadinessRing>
        <div className="flex flex-wrap justify-center gap-2">
          <StatusBadge status={badgeFor(task.status)} />
          {fmt.due(task.due_at, now).late &&
            !['completed', 'cancelled', 'pending_approval'].includes(task.status) && (
              <StatusBadge status="late" />
            )}
        </div>
        <h2 id="task-title" className="text-h1 font-bold text-balance">
          {lt(task.title as LocalizedText, locale)}
        </h2>
        <p className="flex flex-wrap justify-center gap-x-3 gap-y-1 text-label text-text-secondary">
          <span className="tabular-nums">
            {fmt.time(task.due_at)} ·{' '}
            <span
              className={
                fmt.due(task.due_at, now).late ? 'font-semibold text-status-late' : undefined
              }
            >
              {fmt.due(task.due_at, now).text}
            </span>
          </span>
          <span>
            {t('readiness.size', {
              size: fmt.number(Number(task.size)),
              unit: lt(task.template_versions.size_unit as LocalizedText, locale),
            })}
          </span>
        </p>
      </section>

      {active && (
        <InlineAlert
          tone={statusKey === 'ready' ? 'success' : statusKey === 'blocked' ? 'danger' : 'warning'}
          icon={
            statusKey === 'ready' ? CircleCheck : statusKey === 'blocked' ? OctagonX : Hourglass
          }
          title={t(`readiness.status.${statusKey}`)}
        >
          {!online && (
            <span className="inline-flex items-center gap-1.5">
              <WifiOff aria-hidden size={18} />
              {t('readiness.needsConnection')}
            </span>
          )}
        </InlineAlert>
      )}

      <RejectedOps match={(o) => o.scope.kind === 'task' && o.scope.id === task.id} />
      {(error || camera.error) && (
        <p
          role="alert"
          className="inline-flex items-center gap-2 text-label font-semibold text-status-blocked"
        >
          <CircleAlert aria-hidden size={18} />
          {t(`run.errors.${error ?? camera.error!}`)}
        </p>
      )}

      {tip && active && (
        <div
          className="flex gap-3 rounded-xl border border-primary bg-surface p-4 shadow-md"
          role="note"
        >
          <Lightbulb aria-hidden size={24} className="shrink-0 text-accent" />
          <p className="flex-1 text-body">{t('readiness.tip')}</p>
          <button
            type="button"
            aria-label={t('common.close')}
            onClick={() => {
              setTip(false);
              try {
                localStorage.setItem(TIP_KEY, '1');
              } catch {
                // تفضيل محلي فقط
              }
            }}
            className="inline-flex size-touch-console shrink-0 items-center justify-center rounded-full text-text-secondary hover:bg-bg"
          >
            <X aria-hidden size={20} />
          </button>
        </div>
      )}

      {GROUPS.map((group) => {
        const items = task.task_requirements
          .filter((r) => GROUP[r.kind] === group)
          .sort((a, b) => a.position - b.position);
        if (!items.length) return null;
        return (
          <Card as="section" key={group} aria-labelledby={`g-${group}`} className="px-4">
            <header className="flex items-center justify-between border-b border-border py-3">
              <h3 id={`g-${group}`} className="text-card-title font-bold">
                {t(`groups.${group}`)}
              </h3>
              <span className="text-label font-semibold tabular-nums text-text-secondary">
                {items.filter((i) => i.state === 'met').length}/{items.length}
              </span>
            </header>
            <ul className="divide-y divide-border">
              {items.map((r) => {
                let action: React.ReactNode = null;
                if (
                  active &&
                  r.kind === 'condition_photo' &&
                  r.state === 'pending' &&
                  (isDoer || canApprove.data)
                ) {
                  action = (
                    <Button
                      size="field"
                      icon={CameraIcon}
                      loading={camera.busy}
                      onClick={() =>
                        camera.open({
                          purpose: 'condition',
                          hint: r.label
                            ? lt(r.label as LocalizedText, locale)
                            : t('readiness.cleanPhotoHint'),
                          onDone: (photo) =>
                            act(() =>
                              rpc('task_confirm_requirement', {
                                p_requirement: r.id,
                                p_photo: photo.id,
                              }),
                            ),
                        })
                      }
                    >
                      {t('readiness.takePhoto')}
                    </Button>
                  );
                }
                if (active && r.kind === 'site_check' && r.state === 'pending' && canApprove.data) {
                  action = (
                    <Button
                      size="field"
                      variant="secondary"
                      icon={CircleCheck}
                      loading={busy}
                      onClick={() =>
                        act(() => rpc('task_confirm_requirement', { p_requirement: r.id }))
                      }
                    >
                      {t('readiness.confirmCheck')}
                    </Button>
                  );
                }
                if (active && r.kind === 'material' && r.state === 'missing') {
                  const sr = shortages.data?.find((s) => s.requirement_id === r.id);
                  action = sr ? (
                    <p className="text-caption text-text-secondary">
                      {sr.status === 'ordered'
                        ? t('readiness.orderedFromSupplier', { time: fmt.ago(sr.ordered_at!, now) })
                        : t('readiness.notified', { time: fmt.ago(sr.created_at, now) })}
                    </p>
                  ) : null;
                }
                if (active && r.kind === 'asset' && r.state === 'missing' && canApprove.data) {
                  action = (
                    <Button
                      size="field"
                      variant="secondary"
                      icon={Repeat}
                      onClick={() =>
                        setSheet({
                          kind: 'swap',
                          req: r.id,
                          assetKind: r.assets?.kind ?? r.asset_kind ?? '',
                        })
                      }
                    >
                      {t('readiness.swap')}
                    </Button>
                  );
                }
                if (active && r.kind === 'permit' && r.state === 'missing' && canApprove.data) {
                  action = (
                    <Button
                      size="field"
                      variant="secondary"
                      icon={FileBadge}
                      onClick={() => setSheet({ kind: 'permit', req: r.id })}
                    >
                      {t('readiness.recordPermit')}
                    </Button>
                  );
                }
                if (
                  active &&
                  r.kind === 'person_qualification' &&
                  r.state === 'missing' &&
                  canApprove.data
                ) {
                  action = (
                    <Button
                      size="field"
                      variant="secondary"
                      icon={UserRoundCog}
                      onClick={() => setSheet({ kind: 'reassign', docType: r.doc_type_id ?? '' })}
                    >
                      {t('readiness.reassign')}
                    </Button>
                  );
                }
                return (
                  <LiveRequirementRow
                    key={r.id}
                    req={r}
                    unit={unitLabel(r.items?.unit_id)}
                    categoryIcon={
                      r.items ? categoryIcon(cats.data, r.items.category_id) : undefined
                    }
                    predecessorTitle={(() => {
                      const p = predecessors.data?.find((x) => x.id === r.predecessor_task_id);
                      return p ? lt(p.title as LocalizedText, locale) : undefined;
                    })()}
                    action={action}
                  />
                );
              })}
            </ul>
          </Card>
        );
      })}

      <Card className="flex items-center gap-3 p-4">
        {task.assignee ? (
          <Avatar name={lt(task.assignee.full_name as LocalizedText, locale)} size={44} />
        ) : (
          <Avatar name={t('tasks.groupTask')} size={44} />
        )}
        <div className="flex flex-1 flex-col">
          <span className="text-caption text-text-secondary">{t('readiness.assignee')}</span>
          <span className="text-body font-semibold">
            {task.assignee
              ? lt(task.assignee.full_name as LocalizedText, locale)
              : t('tasks.groupTask')}
          </span>
        </div>
        <span className="text-caption text-text-secondary">
          {t('readiness.template', {
            name: lt(task.template_versions.templates.name as LocalizedText, locale),
            version: task.template_versions.version,
          })}
        </span>
      </Card>

      {task.override_at && (
        <InlineAlert
          tone="warning"
          icon={ShieldAlert}
          title={t('readiness.overrideInfo', {
            reason: t(`override.reasons.${task.override_reason as 'small'}`),
          })}
        >
          {task.override_note}
        </InlineAlert>
      )}

      <TaskThread
        task={task}
        steps={[...task.task_steps].sort((a, b) => a.position - b.position)}
        events={events.data ?? []}
      />

      {camera.element}

      <OverrideDialog
        open={overrideOpen}
        onClose={() => setOverrideOpen(false)}
        missing={missing}
        error={error ? t(`run.errors.${error}`) : null}
        onConfirm={(reason, note) =>
          act(async () => {
            const res = await rpc('task_override', {
              p_task: task.id,
              p_reason: reason,
              p_note: note,
            });
            if (!res.error) setOverrideOpen(false);
            return res;
          })
        }
      />

      <Dialog
        open={sheet !== null}
        onClose={() => setSheet(null)}
        variant="sheet"
        title={
          sheet?.kind === 'swap'
            ? t('readiness.swapTitle')
            : sheet?.kind === 'permit'
              ? t('readiness.recordPermit')
              : t('readiness.reassignTitle')
        }
        closeLabel={t('common.close')}
        footer={
          sheet?.kind === 'permit' ? (
            <Button
              size="field"
              fullWidth
              icon={FileBadge}
              loading={busy}
              disabled={!permit.ref.trim() || !permit.until}
              onClick={() =>
                act(async () => {
                  const res = await rpc('task_record_permit', {
                    p_requirement: sheet.req,
                    p_ref: permit.ref.trim(),
                    p_valid_until: new Date(permit.until).toISOString(),
                  });
                  if (!res.error) {
                    setSheet(null);
                    setPermit({ ref: '', until: '' });
                  }
                  return res;
                })
              }
            >
              {t('readiness.savePermit')}
            </Button>
          ) : undefined
        }
      >
        {sheet?.kind === 'permit' && (
          <div className="flex flex-col gap-4">
            <Field htmlFor="permit-ref" label={t('readiness.permitRef')}>
              <TextInput
                id="permit-ref"
                dir="ltr"
                value={permit.ref}
                onChange={(e) => setPermit({ ...permit, ref: e.target.value })}
              />
            </Field>
            <Field htmlFor="permit-until" label={t('readiness.permitUntil')}>
              <TextInput
                id="permit-until"
                type="datetime-local"
                lang="en"
                value={permit.until}
                onChange={(e) => setPermit({ ...permit, until: e.target.value })}
              />
            </Field>
          </div>
        )}
        {sheet?.kind === 'swap' && (
          <ul className="flex flex-col gap-2">
            {(siteAssets.data ?? [])
              .filter((a) => !sheet.assetKind || a.kind === sheet.assetKind)
              .map((a) => {
                const expired =
                  a.calibration_due !== null &&
                  a.calibration_due < new Date().toISOString().slice(0, 10);
                const usable = a.condition === 'ok' && !expired;
                return (
                  <li key={a.id}>
                    <button
                      type="button"
                      disabled={!usable || busy}
                      onClick={() =>
                        act(async () => {
                          const res = await rpc('task_swap_asset', {
                            p_requirement: sheet.req,
                            p_asset: a.id,
                          });
                          if (!res.error) setSheet(null);
                          return res;
                        })
                      }
                      className="flex min-h-touch-primary w-full items-center gap-3 rounded-xl border border-border p-3 text-start enabled:hover:border-primary disabled:opacity-60"
                    >
                      <span className="flex flex-1 flex-col">
                        <span className="text-body font-semibold">
                          {lt(a.name as LocalizedText, locale)}
                        </span>
                        <span className="text-caption text-text-secondary">
                          <bdi dir="ltr">{a.code}</bdi>
                          {a.calibration_due &&
                            ` · ${t('readiness.calibration', { date: fmt.date(`${a.calibration_due}T12:00:00Z`) })}`}
                        </span>
                      </span>
                      {usable ? (
                        <CircleCheck aria-hidden size={22} className="text-status-ready" />
                      ) : (
                        <span className="inline-flex items-center gap-1 text-label font-semibold text-status-blocked">
                          <CircleAlert aria-hidden size={18} />
                          {t(
                            `reasons.${a.condition === 'broken' ? 'broken' : 'calibration_expired'}`,
                          )}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
          </ul>
        )}
        {sheet?.kind === 'reassign' && (
          <ul className="flex flex-col gap-2">
            {(qualified.data ?? []).filter((p) => p.user_id !== task.assignee_id).length === 0 && (
              <li className="text-label text-text-secondary">{t('readiness.noQualified')}</li>
            )}
            {(qualified.data ?? [])
              .filter((p) => p.user_id !== task.assignee_id)
              .map((p) => {
                const name = lt(p.profiles.full_name as LocalizedText, locale);
                return (
                  <li key={p.user_id}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        act(async () => {
                          const res = await rpc('task_reassign', {
                            p_task: task.id,
                            p_assignee: p.user_id,
                          });
                          if (!res.error) setSheet(null);
                          return res;
                        })
                      }
                      className="flex min-h-touch-primary w-full items-center gap-3 rounded-xl border border-border p-3 text-start hover:border-primary"
                    >
                      <Avatar name={name} size={40} />
                      <span className="flex flex-1 flex-col">
                        <span className="text-body font-semibold">{name}</span>
                        {p.expires_at && (
                          <span className="text-caption text-text-secondary">
                            {t('readiness.expires', {
                              date: fmt.date(`${p.expires_at}T12:00:00Z`),
                            })}
                          </span>
                        )}
                      </span>
                      <span className="inline-flex items-center gap-1 text-label font-semibold text-status-ready">
                        <CircleCheck aria-hidden size={18} />
                        {t('readiness.qualified')}
                      </span>
                    </button>
                  </li>
                );
              })}
          </ul>
        )}
      </Dialog>
    </FieldShell>
  );
}
