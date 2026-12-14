'use client';

import type { Locale } from '@tick/i18n';
import type { Tables } from '@tick/db-types';
import { Camera, CircleAlert, CircleCheck, Clock, Copy, ListChecks, Send } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { FieldShell } from '@/components/field/field-shell';
import { useTaskCamera } from '@/components/field/live-task';
import { OfflineNote, PendingBadge, RejectedOps, useMyOutbox } from '@/components/field/sync-bits';
import { useSession } from '@/components/session-provider';
import { Button } from '@/components/ui/button';
import { Card, InlineAlert, KeyValue, Skeleton } from '@/components/ui/primitives';
import { ReadinessRing } from '@/components/ui/readiness-ring';
import { lt, type LocalizedText } from '@/demo/types';
import { Link } from '@/i18n/navigation';
import { haptic } from '@/lib/haptics';
import { useFmt, useNow } from '@/lib/format';
import { runOp } from '@/lib/offline/outbox';
import { usePhotoUrl, useTask, type TaskError } from '@/lib/tasks';
import { useDb } from '@/lib/use-db';

/** الإكمال (البرومبت §10.7.7): الصورة النهائية، المدة مقابل المتوقع، "أرسل للاعتماد"، حركة نجاح واهتزاز. */
export default function DonePage() {
  const { id } = useParams<{ id: string }>();
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const now = useNow();
  const { session } = useSession();
  const outbox = useMyOutbox();
  const { task: q, reload } = useTask(id);
  const task = q.data;
  const site = useDb<Pick<Tables<'sites'>, 'name'>>(
    task && `site-name:${task.site_id}`,
    (db) => db.from('sites').select('name').eq('id', task!.site_id).single(),
    { offline: true },
  );
  const photoCount = useDb<number>(
    task && `photo-count:${task.id}:${task.status}`,
    async (db) => {
      const { count, error } = await db
        .from('task_photos')
        .select('id', { count: 'exact', head: true })
        .eq('task_id', task!.id);
      return { data: count ?? 0, error };
    },
    { offline: true },
  );
  const camera = useTaskCamera(
    task ?? null,
    site.data ? lt(site.data.name as LocalizedText, locale) : '',
  );
  const [finalPhoto, setFinalPhoto] = useState<{
    id: string;
    duplicateOf: string | null;
    queued?: boolean;
  } | null>(null);
  const preview = usePhotoUrl(finalPhoto?.id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TaskError | null>(null);

  useEffect(() => {
    haptic('success');
  }, []);

  if (!task) {
    return (
      <FieldShell live title={t('done.title')} back="/m/tasks" hideNav>
        {q.loading ? <Skeleton className="h-64 rounded-xl" /> : t('errors.notFound')}
      </FieldShell>
    );
  }

  // بلا اتصال: الخطوات والإرسال المعلّقة تُحسب كما ستصل
  const mine = outbox.filter(
    (o) => o.scope.kind === 'task' && o.scope.id === task.id && o.status === 'pending',
  );
  const pendingSteps = new Set(
    mine.filter((o) => o.op === 'task_complete_step').map((o) => o.scope.position),
  );
  const pendingSubmit = mine.some((o) => o.op === 'task_submit');
  const steps = task.task_steps.map((s) =>
    pendingSteps.has(s.position) ? { ...s, status: 'done' } : s,
  );
  const expected = task.expected_minutes;
  const actual = task.started_at
    ? ((task.submitted_at ? new Date(task.submitted_at) : now).getTime() -
        new Date(task.started_at).getTime()) /
      60_000
    : expected;
  const submitted =
    task.status === 'pending_approval' || task.status === 'completed' || pendingSubmit;
  const needsPhoto = task.needs_final_photo && !finalPhoto;

  return (
    <FieldShell
      live
      title={lt(task.title as LocalizedText, locale)}
      back="/m/tasks"
      hideNav
      actionBar={
        submitted ? (
          <Link
            href="/m/tasks"
            className="inline-flex min-h-touch-primary w-full items-center justify-center rounded-xl bg-primary text-card-title font-semibold text-on-primary"
          >
            {t('done.backToTasks')}
          </Link>
        ) : needsPhoto ? (
          <Button
            size="primary"
            fullWidth
            icon={Camera}
            loading={camera.busy}
            onClick={() =>
              camera.open({
                purpose: 'final',
                hint: t('done.finalPhotoHint'),
                onDone: setFinalPhoto,
              })
            }
          >
            {t('done.finalPhoto')}
          </Button>
        ) : (
          <Button
            size="primary"
            fullWidth
            icon={Send}
            loading={busy}
            disabled={task.status !== 'in_progress'}
            onClick={async () => {
              if (!session) return;
              setBusy(true);
              setError(null);
              const res = await runOp({
                user: session.profile.id,
                op: 'task_submit',
                args: { task: task.id, final_photo: finalPhoto?.id ?? null },
                scope: { kind: 'task', id: task.id, title: task.code },
              });
              setBusy(false);
              if (res.error) return setError(res.error.code);
              haptic('success');
              if (!res.queued) reload();
            }}
          >
            {t('done.send')}
          </Button>
        )
      }
    >
      <section className="flex flex-col items-center gap-4 pt-6 text-center">
        <ReadinessRing size="lg" states={[]} outcome="ready" label={t('done.title')} />
        <h2 className="text-h1 font-bold">{submitted ? t('done.sent') : t('done.title')}</h2>
        <p className="max-w-sm text-body-lg text-text-secondary">
          {submitted ? t('done.sentBody') : t('done.body')}
        </p>
        {pendingSubmit && <PendingBadge />}
      </section>
      <OfflineNote stale={q.stale} />
      <RejectedOps match={(o) => o.scope.kind === 'task' && o.scope.id === task.id} />

      {finalPhoto && (preview.data || finalPhoto.queued) && !submitted && (
        <Card className="flex flex-col gap-3 overflow-hidden">
          {preview.data ? (
            // eslint-disable-next-line @next/next/no-img-element -- صورة المهمة من المخزن الخاص برابط مؤقت
            <img
              src={preview.data}
              alt={t('done.finalPhoto')}
              className="aspect-video w-full object-cover"
            />
          ) : (
            <PendingBadge className="px-4 pt-3" />
          )}
          <div className="flex items-center justify-between gap-2 px-4 pb-3">
            <span className="inline-flex items-center gap-2 text-label font-semibold text-status-ready">
              <CircleCheck aria-hidden size={18} />
              {t('done.photoReady')}
            </span>
            <Button
              size="console"
              variant="ghost"
              icon={Camera}
              onClick={() =>
                camera.open({
                  purpose: 'final',
                  hint: t('done.finalPhotoHint'),
                  onDone: setFinalPhoto,
                })
              }
            >
              {t('camera.retake')}
            </Button>
          </div>
        </Card>
      )}
      {finalPhoto?.duplicateOf && (
        <InlineAlert tone="warning" icon={Copy} title={t('done.duplicateTitle')}>
          {t('done.duplicateBody')}
        </InlineAlert>
      )}

      <Card className="p-4">
        <dl className="grid grid-cols-3 gap-4 text-center">
          <div className="flex flex-col items-center gap-1">
            <Clock aria-hidden size={22} className="text-text-secondary" />
            <KeyValue label={t('done.duration')} value={fmt.duration(actual)} />
            <span
              className={
                actual > expected
                  ? 'text-caption font-semibold text-status-checking'
                  : 'text-caption text-text-secondary'
              }
            >
              {t('done.expected', { duration: fmt.duration(expected) })}
            </span>
          </div>
          <div className="flex flex-col items-center gap-1">
            <ListChecks aria-hidden size={22} className="text-text-secondary" />
            <KeyValue
              label={t('done.steps')}
              value={`${steps.filter((s) => s.status === 'done').length}/${steps.length}`}
            />
          </div>
          <div className="flex flex-col items-center gap-1">
            <Camera aria-hidden size={22} className="text-text-secondary" />
            <KeyValue label={t('done.photos')} value={photoCount.data ?? 0} />
          </div>
        </dl>
      </Card>

      {(error || camera.error) && (
        <p
          role="alert"
          className="inline-flex items-center gap-2 text-label font-semibold text-status-blocked"
        >
          <CircleAlert aria-hidden size={18} />
          {t(`run.errors.${error ?? camera.error!}`)}
        </p>
      )}
      {camera.element}
    </FieldShell>
  );
}
