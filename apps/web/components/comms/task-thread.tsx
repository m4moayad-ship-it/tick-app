'use client';

import {
  applyMention,
  commentProblem,
  DELAY_REASONS,
  mentionQuery,
  mergeTimeline,
  type DelayReason,
  type TaskStatus,
} from '@tick/domain';
import type { Locale } from '@tick/i18n';
import {
  AlarmClock,
  AtSign,
  CircleDot,
  ImagePlus,
  MessageSquareText,
  SendHorizontal,
  TriangleAlert,
  X,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { PendingBadge } from '@/components/field/sync-bits';
import { useSession } from '@/components/session-provider';
import { badgeFor } from '@/components/status';
import { InlineAlert, Skeleton } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { useChatDirectory, type Person } from '@/lib/chat';
import { cn } from '@/lib/cn';
import {
  commsRpc,
  uploadPrivate,
  useSignedUrl,
  useTaskComments,
  type CommsError,
  type TaskComment,
} from '@/lib/comms';
import { useFmt } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { compressImage, extensionOf } from '@/lib/image';
import { runOp, useOutbox } from '@/lib/offline/outbox';
import type { TaskEvent } from '@/lib/tasks';

type ThreadTask = { id: string; code: string; status: string; site_id: string };
type Step = { position: number; title: unknown };

const EVENT_KINDS = new Set([
  'created',
  'transition',
  'checked',
  'confirmed',
  'step',
  'photo',
  'flag',
  'flag_cleared',
  'approved',
  'rejected',
  'assigned',
  'escalated',
]);

function CommentPhoto({ path, label }: { path: string; label: string }) {
  const url = useSignedUrl('task-photos', path);
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element -- رابط مؤقت موقّع من مخزن خاص
    <img src={url} alt={label} className="max-h-60 w-full rounded-lg object-cover" />
  ) : (
    <Skeleton className="aspect-video w-48 rounded-lg" />
  );
}

/** سبب التأخير: لون + أيقونة + نص */
export function DelayChip({ reason }: { reason: string }) {
  const t = useTranslations('comms');
  return (
    <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-status-checking-subtle px-3 py-1 text-caption font-bold text-status-checking">
      <AlarmClock aria-hidden size={14} />
      {t('comments.delay')}: {t(`reasons.${reason as DelayReason}`)}
    </span>
  );
}

/**
 * التعليقات وسجل المهمة: خط زمني واحد بالأحداث والتعليقات، وكتابة تعليق على المهمة أو خطوة،
 * بإشارة @ وصورة، وأسباب التأخير الجاهزة بضغطة. يعمل ولو أُطفئت المحادثات.
 */
export function TaskThread({
  task,
  steps = [],
  events,
  step,
  showTimeline = true,
}: {
  task: ThreadTask;
  steps?: Step[];
  events: TaskEvent[];
  /** الخطوة المختارة مسبقاً (من شاشة التنفيذ) */
  step?: number;
  showTimeline?: boolean;
}) {
  const t = useTranslations();
  const c = useTranslations('comms');
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const { session } = useSession();
  const me = session?.claims.sub ?? null;
  const co = session?.company?.id ?? null;
  const comments = useTaskComments(task.id);
  const dir = useChatDirectory();
  const [draft, setDraft] = useState('');
  const [target, setTarget] = useState<number | null>(step ?? null);
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [mentions, setMentions] = useState<Array<{ id: string; token: string }>>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<CommsError | 'too_long' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const closed = task.status === 'completed' || task.status === 'cancelled';
  // تعليقات كُتبت بلا اتصال وتنتظر الإرسال
  const queued = useOutbox(me).filter(
    (o) => o.op === 'task_comment_add' && o.args.task === task.id && o.status === 'pending',
  );

  const name = (id: string | null | undefined) => {
    if (!id) return '';
    const p = dir.people.get(id);
    return p ? lt(p.name as LocalizedText, locale) : '';
  };
  const personName = (p: Person) => lt(p.name as LocalizedText, locale);
  const query = mentionQuery(draft);
  const suggestions =
    query !== null
      ? [...dir.people.values()]
          .filter((p) => p.user_id !== me && personName(p).startsWith(query.replace(/_/g, ' ')))
          .slice(0, 6)
      : [];

  async function post(reason?: DelayReason) {
    const body = draft.trim();
    const problem = commentProblem({
      body,
      photo: Boolean(photo),
      delayReason: reason ?? null,
      taskStatus: task.status,
    });
    if (problem) {
      setError(problem);
      return;
    }
    if (!co) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    const mentioned = mentions.filter((m) => body.includes(m.token)).map((m) => m.id);
    if (!navigator.onLine && me) {
      // بلا اتصال: يُحفظ في الصندوق الصادر بمعرّف من الجوال، ويُرسل مرة واحدة عند عودة الاتصال
      const photoPath = photo
        ? `${co}/${task.id}/comments/${crypto.randomUUID()}.${extensionOf(photo)}`
        : null;
      const res = await runOp({
        user: me,
        op: 'task_comment_add',
        args: {
          task: task.id,
          body: body || null,
          step: target,
          photo_path: photoPath,
          delay_reason: reason ?? null,
          mentions: mentioned,
          client_id: crypto.randomUUID(),
        },
        scope: { kind: 'task', id: task.id, title: task.code },
        blobs:
          photo && photoPath
            ? [{ bucket: 'task-photos', path: photoPath, blob: photo, contentType: photo.type }]
            : [],
      }).catch(() => null);
      setBusy(false);
      if (!res || res.error) {
        setError('failed');
        return;
      }
      haptic('success');
      setNotice(c('comments.queued'));
      setDraft('');
      setPhoto(null);
      setMentions([]);
      return;
    }
    let path: string | null = null;
    if (photo) {
      path = `${co}/${task.id}/comments/${crypto.randomUUID()}.${extensionOf(photo)}`;
      if (!(await uploadPrivate('task-photos', path, photo))) {
        setBusy(false);
        setError(navigator.onLine ? 'failed' : 'offline');
        return;
      }
    }
    const res = await commsRpc<number>('task_comment_add', {
      p_task: task.id,
      p_body: body || null,
      p_step: target,
      p_photo_path: path,
      p_delay_reason: reason ?? null,
      p_mentions: mentioned,
      p_client_id: crypto.randomUUID(),
    });
    setBusy(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    haptic('success');
    setNotice(reason ? c('comments.delaySent') : c('comments.sent'));
    setDraft('');
    setPhoto(null);
    setMentions([]);
    comments.reload();
  }

  const timeline = mergeTimeline(
    events.filter((e) => EVENT_KINDS.has(e.kind)),
    comments.data ?? [],
  );

  return (
    <section aria-labelledby="thread-title" className="flex flex-col gap-4">
      <h2 id="thread-title" className="inline-flex items-center gap-2 text-h3 font-bold">
        <MessageSquareText aria-hidden size={22} className="text-primary" />
        {c('comments.title')}
      </h2>

      {/* الكتابة */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-3">
        {steps.length > 0 && (
          <label className="flex flex-col gap-1 text-label font-semibold">
            {c('comments.target')}
            <select
              value={target ?? ''}
              onChange={(e) => setTarget(e.target.value === '' ? null : Number(e.target.value))}
              className="min-h-touch-min rounded-lg border border-border-input bg-surface px-3 text-body"
            >
              <option value="">{c('comments.wholeTask')}</option>
              {steps.map((s) => (
                <option key={s.position} value={s.position}>
                  {c('comments.onStep', { n: s.position + 1 })} ·{' '}
                  {lt(s.title as LocalizedText, locale)}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="relative">
          {suggestions.length > 0 && (
            <ul
              role="listbox"
              aria-label={c('comments.mentionsLabel')}
              className="absolute bottom-full z-10 mb-2 w-full overflow-hidden rounded-xl border border-border bg-surface-raised shadow-lg"
            >
              {suggestions.map((p) => (
                <li key={p.user_id} role="option" aria-selected={false}>
                  <button
                    type="button"
                    onClick={() => {
                      const next = applyMention(draft, personName(p));
                      const token = `@${personName(p).replace(/\s+/g, '_')}`;
                      setDraft(next);
                      setMentions([
                        ...mentions.filter((m) => m.id !== p.user_id),
                        { id: p.user_id, token },
                      ]);
                    }}
                    className="flex min-h-touch-min w-full items-center gap-2 px-4 text-start text-body hover:bg-bg"
                  >
                    <AtSign aria-hidden size={16} className="text-primary" />
                    <strong>{personName(p)}</strong>
                    <span className="text-caption text-text-secondary">
                      {t(`roles.${p.role as 'worker'}`)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <label htmlFor={`comment-${task.id}`} className="sr-only">
            {c('comments.placeholder')}
          </label>
          <textarea
            id={`comment-${task.id}`}
            rows={2}
            value={draft}
            maxLength={1000}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={c('comments.placeholder')}
            className="min-h-touch-min w-full resize-none rounded-xl border border-border-input bg-surface px-4 py-3 text-body focus:border-primary focus:outline-none"
          />
        </div>
        {photo && (
          <div className="flex items-center gap-2 text-label">
            <ImagePlus aria-hidden size={18} className="text-primary" />
            {c('comments.photo')}
            <button
              type="button"
              onClick={() => setPhoto(null)}
              aria-label={c('comments.removePhoto')}
              className="inline-flex size-touch-compact items-center justify-center rounded-full hover:bg-bg"
            >
              <X aria-hidden size={16} />
            </button>
          </div>
        )}
        <div className="flex items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) setPhoto(await compressImage(f, 'photo'));
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={busy}
            className="inline-flex min-h-touch-min items-center gap-2 rounded-xl px-3 text-label font-semibold text-text-secondary hover:bg-bg"
          >
            <ImagePlus aria-hidden size={22} />
            {c('comments.attach')}
          </button>
          <button
            type="button"
            onClick={() => void post()}
            disabled={busy || (!draft.trim() && !photo)}
            className="ms-auto inline-flex min-h-touch-min items-center gap-2 rounded-xl bg-primary px-4 text-label font-semibold text-on-primary disabled:bg-border-strong"
          >
            <SendHorizontal aria-hidden size={20} className="rtl:-scale-x-100" />
            {c('comments.send')}
          </button>
        </div>
        {!closed && (
          <div className="flex flex-col gap-2 border-t border-border pt-3">
            <p className="text-label font-semibold">{c('comments.delayTitle')}</p>
            <div
              role="group"
              aria-label={c('comments.delayTitle')}
              className="flex flex-wrap gap-2"
            >
              {DELAY_REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  disabled={busy}
                  onClick={() => void post(r)}
                  className="inline-flex min-h-touch-console items-center gap-1.5 rounded-full border border-status-checking bg-status-checking-subtle px-3 text-label font-semibold text-status-checking hover:opacity-90"
                >
                  <AlarmClock aria-hidden size={16} />
                  {c(`reasons.${r}`)}
                </button>
              ))}
            </div>
            <p className="text-caption text-text-secondary">{c('comments.otherHint')}</p>
          </div>
        )}
        {error && (
          <InlineAlert
            tone="danger"
            icon={TriangleAlert}
            title={
              error === 'not_allowed'
                ? t('run.errors.not_allowed')
                : c(
                    `comments.errors.${(['comment_empty', 'reason_note_required', 'task_closed', 'too_long', 'offline'] as const).includes(error as 'offline') ? (error as 'offline') : 'failed'}`,
                  )
            }
          />
        )}
        {notice && !error && (
          <p role="status" className="text-label font-semibold text-status-ready">
            {notice}
          </p>
        )}
      </div>

      {/* السجل */}
      {showTimeline &&
        (!comments.data
          ? queued.length === 0 && <Skeleton className="h-32 rounded-xl" />
          : timeline.length === 0
            ? queued.length === 0 && (
                <p className="text-label text-text-secondary">{c('comments.empty')}</p>
              )
            : null)}
      {showTimeline && ((comments.data && timeline.length > 0) || queued.length > 0) && (
        <ol className="relative flex flex-col gap-4 border-s-2 border-border ps-5">
          {timeline.map((x) =>
            x.type === 'event'
              ? renderEvent(x.item, name(x.item.actor_id))
              : renderComment(
                  x.item,
                  name(x.item.author_id),
                  `${fmt.date(x.at)} ${fmt.time(x.at)}`,
                ),
          )}
          {queued.map((o) => (
            <li
              key={`q${o.key}`}
              className="relative flex flex-col gap-1.5"
              data-testid="comment-queued"
            >
              <span
                aria-hidden
                className="absolute -start-[1.65rem] top-1 size-3.5 rounded-full bg-offline-icon ring-2 ring-surface"
              />
              <div className="flex flex-col gap-1.5 rounded-xl border border-dashed border-border-strong bg-surface p-3">
                <span className="inline-flex flex-wrap items-center gap-2 text-caption text-text-secondary">
                  <MessageSquareText aria-hidden size={14} />
                  <strong className="text-label text-text">{t('chat.you')}</strong>
                  <PendingBadge />
                </span>
                {typeof o.args.delay_reason === 'string' && (
                  <DelayChip reason={o.args.delay_reason} />
                )}
                {typeof o.args.body === 'string' && (
                  <p className="whitespace-pre-wrap text-body">{o.args.body}</p>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );

  function renderEvent(e: TaskEvent, who: string) {
    return (
      <li key={`e${e.id}`} className="relative flex flex-col">
        <span
          aria-hidden
          className="absolute -start-[1.6rem] top-1.5 size-3 rounded-full bg-primary"
        />
        <span className="inline-flex items-center gap-1.5 text-label font-semibold">
          <CircleDot aria-hidden size={14} className="text-text-tertiary" />
          {e.kind === 'transition' && e.to_status
            ? c('events.transition', {
                status: t(`status.${badgeFor(e.to_status as TaskStatus)}`),
              })
            : c(`events.${e.kind as 'created'}`)}
          {e.reason && ` · ${e.reason}`}
        </span>
        <span className="text-caption text-text-secondary">
          {who && `${who} · `}
          {fmt.date(e.at)} {fmt.time(e.at)}
        </span>
        {e.note && <span className="text-caption">{e.note}</span>}
      </li>
    );
  }

  function renderComment(cm: TaskComment, who: string, when: string) {
    const mine = cm.author_id === me;
    const mentionsMe = me ? cm.mentions.includes(me) : false;
    return (
      <li key={`c${cm.id}`} className="relative flex flex-col gap-1.5">
        <span
          aria-hidden
          className={cn(
            'absolute -start-[1.65rem] top-1 size-3.5 rounded-full ring-2 ring-surface',
            cm.delay_reason ? 'bg-status-checking' : 'bg-status-in-progress',
          )}
        />
        <div
          className={cn(
            'flex flex-col gap-1.5 rounded-xl border p-3',
            mentionsMe ? 'border-primary bg-primary-subtle' : 'border-border bg-surface',
          )}
        >
          <span className="inline-flex flex-wrap items-center gap-2 text-caption text-text-secondary">
            <MessageSquareText aria-hidden size={14} />
            <strong className="text-label text-text">{mine ? t('chat.you') : who}</strong>
            {cm.step_position !== null && (
              <span className="rounded-full bg-bg px-2 py-0.5 font-semibold">
                {c('comments.onStep', { n: cm.step_position + 1 })}
              </span>
            )}
            <span>{when}</span>
          </span>
          {cm.delay_reason && <DelayChip reason={cm.delay_reason} />}
          {cm.photo_path && <CommentPhoto path={cm.photo_path} label={c('comments.photo')} />}
          {cm.body && <p className="whitespace-pre-wrap text-body">{cm.body}</p>}
        </div>
      </li>
    );
  }
}
