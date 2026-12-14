'use client';

import type { Tables } from '@tick/db-types';
import type { TaskStatus } from '@tick/domain';
import type { Locale } from '@tick/i18n';
import {
  Bell,
  BellOff,
  Check,
  CheckCheck,
  Clock,
  ImagePlus,
  SendHorizontal,
  Siren,
  TriangleAlert,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { VoicePlayer, VoiceRecorder } from '@/components/comms/voice';
import { useConversationTitle, useSystemText } from '@/components/field/chat-bits';
import { OfflineNote, PendingBadge, RejectedOps, useMyOutbox } from '@/components/field/sync-bits';
import { FieldShell } from '@/components/field/field-shell';
import { useSession } from '@/components/session-provider';
import { StatusBadge } from '@/components/status-badge';
import { badgeFor } from '@/components/status';
import { Dialog } from '@/components/ui/dialog';
import { InlineAlert, Skeleton } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { Link } from '@/i18n/navigation';
import {
  nudgePush,
  useChatDirectory,
  useChatPhotoUrl,
  useConversation,
  type ChatMessage,
  type Person,
} from '@/lib/chat';
import { cn } from '@/lib/cn';
import { pendingBlobUrl, runOp } from '@/lib/offline/outbox';
import { useFmt, useNow } from '@/lib/format';
import { rpc, type TaskError } from '@/lib/tasks';
import { useDb } from '@/lib/use-db';

type Mention = { id: string; token: string };

/** تصغير الصورة قبل الرفع (أقصى ضلع 1600، JPEG) */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b ?? file), 'image/jpeg', 0.82));
}

function Photo({ path, label }: { path: string; label: string }) {
  const url = useChatPhotoUrl(path);
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element -- رابط مؤقت موقّع من مخزن خاص
    <img src={url} alt={label} className="max-h-72 w-full rounded-lg object-cover" />
  ) : (
    <Skeleton className="aspect-video w-56 rounded-lg" />
  );
}

/** صورة رسالة لم تُرسل بعد: من الجهاز */
function PendingPhoto({ path, label }: { path: string; label: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let made: string | null = null;
    void pendingBlobUrl(path).then((u) => {
      made = u;
      setUrl(u);
    });
    return () => {
      if (made) URL.revokeObjectURL(made);
    };
  }, [path]);
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element -- صورة محلية لم تُرفع بعد
    <img src={url} alt={label} className="max-h-72 w-full rounded-lg object-cover opacity-80" />
  ) : (
    <Skeleton className="aspect-video w-56 rounded-lg" />
  );
}

/** المحادثة (البرومبت §10.7.13): رسائلي على جهة النهاية، أحداث النظام في المنتصف، رأس المهمة مثبّت، @ وعاجل وصور */
export default function ChatThreadPage() {
  const { id } = useParams<{ id: string }>();
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const now = useNow(60_000);
  const { session } = useSession();
  const me = session?.claims.sub ?? null;
  const co = session?.company?.id ?? null;
  const { conv, messages, receipts } = useConversation(id);
  const dir = useChatDirectory();
  const title = useConversationTitle();
  const systemText = useSystemText();
  const c = conv.data;
  const task = useDb<Pick<Tables<'tasks'>, 'id' | 'code' | 'title' | 'status' | 'site_id'>>(
    c?.task_id ? `chat-task:${c.task_id}` : null,
    (db) =>
      db.from('tasks').select('id, code, title, status, site_id').eq('id', c!.task_id!).single(),
    { offline: true },
  );
  const mine = useDb<Pick<Tables<'conversation_members'>, 'muted_until'> | null>(
    co && me && id ? `my-member:${id}` : null,
    (db) =>
      db
        .from('conversation_members')
        .select('muted_until')
        .eq('conversation_id', id)
        .eq('user_id', me!)
        .maybeSingle(),
    { offline: true },
  );
  const [draft, setDraft] = useState('');
  const [mentions, setMentions] = useState<Mention[]>([]);
  const [urgent, setUrgent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TaskError | 'message_empty' | null>(null);
  const [muteOpen, setMuteOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const list = messages.data ?? [];
  // رسائلي المكتوبة بلا اتصال: تظهر بعلامة الانتظار حتى تصل (ثم تحل محلها الرسالة نفسها)
  const sentIds = new Set(list.map((m) => m.client_id).filter(Boolean));
  const outgoing = useMyOutbox().filter(
    (o) => o.op === 'chat_send' && o.scope.id === id && !sentIds.has(o.args.client_id as string),
  );

  // فتح المحادثة ووصول رسائل جديدة وهي أمامي = قُرئت
  useEffect(() => {
    if (id && list.length && document.visibilityState === 'visible')
      void rpc('chat_mark_read', { p_conversation: id });
  }, [id, list.length]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [list.length, outgoing.length]);

  const name = (p?: Person) => (p ? lt(p.name as LocalizedText, locale) : '');
  // من يمكن ذكره: من يرى المحادثة
  const audience = [...dir.people.values()].filter((p) => {
    if (!c || p.user_id === me) return false;
    if (c.kind === 'site')
      return dir.members.some((m) => m.user_id === p.user_id && m.site_id === c.site_id);
    if (c.kind === 'department')
      return dir.members.some(
        (m) => m.user_id === p.user_id && m.department_id === c.department_id,
      );
    if (c.kind === 'task')
      return dir.members.some((m) => m.user_id === p.user_id && m.site_id === task.data?.site_id);
    return c.direct_key?.includes(p.user_id) ?? false;
  });
  const query = /@(\S*)$/.exec(draft)?.[1];
  const suggestions =
    query !== undefined ? audience.filter((p) => name(p).startsWith(query)).slice(0, 6) : [];
  const mutedNow = Boolean(mine.data?.muted_until && new Date(mine.data.muted_until) > now);

  // الإرسال عبر الصندوق الصادر: مباشرة إن وُجد اتصال، وإلا تنتظر في الجهاز
  async function send(photo?: Blob) {
    const body = draft.trim();
    if (!c || !co || !me || (!body && !photo)) return;
    setBusy(true);
    setError(null);
    const ids = mentions.filter((m) => body.includes(m.token)).map((m) => m.id);
    const path = photo ? `${co}/${c.id}/${crypto.randomUUID()}.jpg` : null;
    const res = await runOp({
      user: me,
      op: 'chat_send',
      args: {
        conversation: c.id,
        body: photo ? body || null : body,
        photo_path: path,
        mentions: ids,
        urgent,
        client_id: crypto.randomUUID(),
      },
      scope: { kind: 'chat', id: c.id, title: heading },
      blobs:
        photo && path
          ? [{ bucket: 'chat-photos', path, blob: photo, contentType: photo.type || 'image/jpeg' }]
          : [],
    });
    setBusy(false);
    if (res.error) {
      setError(res.error.code);
      return;
    }
    setDraft('');
    setMentions([]);
    setUrgent(false);
    if (!res.queued) {
      messages.reload();
      nudgePush();
    }
  }

  async function attach(file: File | undefined) {
    if (!file || !c || !co) return;
    await send(await shrink(file));
  }

  async function mute(until: string | null) {
    await rpc('chat_mute', { p_conversation: id, p_until: until });
    setMuteOpen(false);
    mine.reload();
  }

  // علامات التسليم لرسائلي: المباشرة دقيقة، والمجموعة "قرأها N"
  const ticks = (m: ChatMessage) => {
    const others = receipts.data ?? [];
    const read = others.filter((r) => r.last_read_at && r.last_read_at >= m.created_at).length;
    const delivered = others.filter(
      (r) => r.last_delivered_at && r.last_delivered_at >= m.created_at,
    ).length;
    if (c?.kind === 'direct') {
      if (read) return { icon: CheckCheck, label: t('chat.ticks.read'), read: true };
      if (delivered) return { icon: CheckCheck, label: t('chat.ticks.delivered'), read: false };
      return { icon: Check, label: t('chat.ticks.sent'), read: false };
    }
    if (read)
      return { icon: CheckCheck, label: t('chat.readBy', { n: read }), read: true, count: read };
    if (delivered) return { icon: CheckCheck, label: t('chat.ticks.delivered'), read: false };
    return { icon: Check, label: t('chat.ticks.sent'), read: false };
  };

  const heading = c
    ? title(
        {
          kind: c.kind as 'site',
          site_id: c.site_id,
          department_id: c.department_id,
          task_id: c.task_id,
          other_user: c.direct_key?.split(':').find((u) => u !== me) ?? null,
        },
        dir,
        task.data,
      )
    : '';

  if (conv.data === null && !conv.loading) {
    // تعذّر التحميل (غالباً بلا اتصال ولا نسخة في الجهاز) ليس "غير موجودة"
    return (
      <FieldShell live title={t('nav.chat')} back="/m/chat">
        {conv.error ? (
          <>
            <OfflineNote />
            <InlineAlert
              tone="danger"
              icon={TriangleAlert}
              title={t('tasks.loadError')}
              action={
                <button
                  type="button"
                  onClick={conv.reload}
                  className="text-label font-semibold underline"
                >
                  {t('common.retry')}
                </button>
              }
            />
          </>
        ) : (
          t('errors.notFound')
        )}
      </FieldShell>
    );
  }

  return (
    <FieldShell
      live
      title={heading}
      back="/m/chat"
      hideNav
      trailing={
        <button
          type="button"
          onClick={() => setMuteOpen(true)}
          aria-label={mutedNow ? t('chat.unmute') : t('chat.mute')}
          className="inline-flex size-touch-min items-center justify-center rounded-full text-text-secondary hover:bg-bg"
        >
          {mutedNow ? <BellOff aria-hidden size={22} /> : <Bell aria-hidden size={22} />}
        </button>
      }
      actionBar={
        <div className="relative flex flex-col gap-2">
          {suggestions.length > 0 && (
            <ul
              role="listbox"
              aria-label={t('chat.mentions')}
              className="absolute bottom-full mb-2 w-full overflow-hidden rounded-xl border border-border bg-surface-raised shadow-lg"
            >
              {suggestions.map((p) => (
                <li key={p.user_id} role="option" aria-selected={false}>
                  <button
                    type="button"
                    onClick={() => {
                      const token = `@${name(p).split(' ')[0]}`;
                      setDraft(draft.replace(/@\S*$/, `${token} `));
                      setMentions([
                        ...mentions.filter((m) => m.id !== p.user_id),
                        { id: p.user_id, token },
                      ]);
                    }}
                    className="flex min-h-touch-min w-full items-center gap-2 px-4 text-start text-body hover:bg-bg"
                  >
                    <strong>{name(p)}</strong>
                    <span className="text-caption text-text-secondary">
                      {t(`roles.${p.role as 'worker'}`)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {error && (
            <InlineAlert
              tone="danger"
              icon={TriangleAlert}
              title={t(`run.errors.${error === 'message_empty' ? 'failed' : error}`)}
            />
          )}
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            {!recording && (
              <>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="sr-only"
                  tabIndex={-1}
                  aria-hidden
                  onChange={(e) => void attach(e.target.files?.[0])}
                />
                <button
                  type="button"
                  aria-label={t('chat.attach')}
                  disabled={busy}
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex size-touch-min shrink-0 items-center justify-center rounded-full text-text-secondary hover:bg-bg"
                >
                  <ImagePlus aria-hidden size={24} />
                </button>
                <button
                  type="button"
                  aria-pressed={urgent}
                  aria-label={t('chat.urgent')}
                  onClick={() => setUrgent((v) => !v)}
                  className={cn(
                    'inline-flex size-touch-min shrink-0 items-center justify-center rounded-full',
                    urgent
                      ? 'bg-status-blocked text-on-primary'
                      : 'text-text-secondary hover:bg-bg',
                  )}
                >
                  <Siren aria-hidden size={22} />
                </button>
                <label className="sr-only" htmlFor="composer">
                  {t('chat.typeMessage')}
                </label>
                <textarea
                  id="composer"
                  rows={1}
                  value={draft}
                  maxLength={4000}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void send();
                    }
                  }}
                  placeholder={urgent ? t('chat.urgentPlaceholder') : t('chat.typeMessage')}
                  className={cn(
                    'max-h-32 min-h-touch-min flex-1 resize-none rounded-3xl border bg-surface px-4 py-3 text-body focus:outline-none',
                    urgent ? 'border-status-blocked' : 'border-border-input focus:border-primary',
                  )}
                />
              </>
            )}
            {draft.trim() ? (
              <button
                type="submit"
                aria-label={t('chat.send')}
                disabled={busy}
                className="inline-flex size-touch-min shrink-0 items-center justify-center rounded-full bg-primary text-on-primary disabled:bg-border-strong"
              >
                <SendHorizontal aria-hidden size={22} className="rtl:-scale-x-100" />
              </button>
            ) : (
              c && (
                <VoiceRecorder
                  conversationId={c.id}
                  disabled={busy}
                  onRecordingChange={setRecording}
                  onSent={() => {
                    messages.reload();
                    nudgePush();
                  }}
                />
              )
            )}
          </form>
        </div>
      }
    >
      {task.data && (
        <Link
          href={`/m/tasks/${task.data.id}`}
          className="sticky top-16 z-10 -mx-4 flex items-center gap-3 border-b border-border bg-surface px-4 py-3"
        >
          <StatusBadge status={badgeFor(task.data.status as TaskStatus)} />
          <span className="truncate text-label font-semibold">
            {task.data.code} · {lt(task.data.title as LocalizedText, locale)}
          </span>
        </Link>
      )}
      {!messages.data || dir.loading ? (
        <Skeleton className="h-64 rounded-xl" />
      ) : (
        <ol className="flex flex-col gap-3" aria-live="polite">
          {list.map((m) => {
            if (m.kind === 'system') {
              return (
                <li key={m.id} className="flex justify-center">
                  <span className="max-w-[85%] rounded-full bg-bg px-4 py-1.5 text-center text-caption font-semibold text-text-secondary ring-1 ring-border">
                    {systemText(m.event, m.data, dir.people)} · {fmt.time(m.created_at)}
                  </span>
                </li>
              );
            }
            const isMine = m.author_id === me;
            const author = dir.people.get(m.author_id ?? '');
            const tk = isMine ? ticks(m) : null;
            const mentionsMe = me ? m.mentions.includes(me) : false;
            return (
              <li key={m.id} className={cn('flex', isMine ? 'justify-end' : 'justify-start')}>
                <div
                  className={cn(
                    'flex max-w-[80%] flex-col gap-1 rounded-2xl px-4 py-2.5',
                    isMine
                      ? 'rounded-ee-md bg-primary text-on-primary'
                      : 'rounded-es-md border bg-surface',
                    !isMine && (m.urgent || mentionsMe)
                      ? 'border-status-blocked'
                      : !isMine && 'border-border',
                  )}
                >
                  {!isMine && author && (
                    <span className="text-caption font-bold text-primary">{name(author)}</span>
                  )}
                  {m.urgent && (
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 text-caption font-bold',
                        isMine ? 'text-on-primary' : 'text-status-blocked',
                      )}
                    >
                      <Siren aria-hidden size={14} />
                      {t('chat.urgent')}
                    </span>
                  )}
                  {m.photo_path && <Photo path={m.photo_path} label={t('chat.photo')} />}
                  {m.kind === 'voice' && (
                    <VoicePlayer path={m.voice_path} seconds={m.voice_seconds ?? 0} mine={isMine} />
                  )}
                  {m.body && <p className="whitespace-pre-wrap text-body">{m.body}</p>}
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 self-end text-caption tabular-nums',
                      isMine ? 'text-on-primary/80' : 'text-text-tertiary',
                    )}
                  >
                    {fmt.time(m.created_at)}
                    {tk && (
                      <>
                        <tk.icon
                          aria-label={tk.label}
                          size={16}
                          className={tk.read ? 'text-on-primary' : undefined}
                          strokeWidth={tk.read ? 3 : 2}
                        />
                        {'count' in tk && tk.count ? (
                          <span>{t('chat.readByShort', { n: tk.count })}</span>
                        ) : null}
                      </>
                    )}
                  </span>
                </div>
              </li>
            );
          })}
          {outgoing.map((o) => (
            <li key={o.key} className="flex justify-end">
              <div
                className={cn(
                  'flex max-w-[80%] flex-col gap-1 rounded-2xl rounded-ee-md px-4 py-2.5',
                  o.status === 'rejected'
                    ? 'border border-status-blocked bg-surface'
                    : 'bg-primary/70 text-on-primary',
                )}
              >
                {Boolean(o.args.urgent) && (
                  <span className="inline-flex items-center gap-1 text-caption font-bold">
                    <Siren aria-hidden size={14} />
                    {t('chat.urgent')}
                  </span>
                )}
                {typeof o.args.photo_path === 'string' && (
                  <PendingPhoto path={o.args.photo_path} label={t('chat.photo')} />
                )}
                {typeof o.args.body === 'string' && o.args.body && (
                  <p className="whitespace-pre-wrap text-body">{o.args.body}</p>
                )}
                <span className="inline-flex items-center gap-1 self-end text-caption tabular-nums">
                  {fmt.time(o.clientAt)}
                  {o.status === 'pending' && <PendingBadge className="text-on-primary" />}
                </span>
              </div>
            </li>
          ))}
          {list.length === 0 && outgoing.length === 0 && (
            <li className="flex flex-col items-center gap-2 py-10 text-center text-label text-text-secondary">
              <Clock aria-hidden size={28} />
              {t('chat.noMessages')}
            </li>
          )}
        </ol>
      )}
      <RejectedOps match={(o) => o.scope.kind === 'chat' && o.scope.id === id} />
      <div ref={end} />

      <Dialog
        open={muteOpen}
        onClose={() => setMuteOpen(false)}
        variant="sheet"
        title={mutedNow ? t('chat.unmute') : t('chat.mute')}
        closeLabel={t('common.close')}
      >
        <div className="flex flex-col gap-2">
          {mutedNow ? (
            <button
              type="button"
              onClick={() => mute(null)}
              className="min-h-touch-min rounded-xl border border-border px-4 text-start text-body font-semibold hover:bg-bg"
            >
              {t('chat.unmute')}
            </button>
          ) : (
            (
              [
                ['1h', 1],
                ['8h', 8],
                ['week', 24 * 7],
                ['always', 24 * 365 * 50],
              ] as const
            ).map(([k, hours]) => (
              <button
                key={k}
                type="button"
                onClick={() => mute(new Date(now.getTime() + hours * 3_600_000).toISOString())}
                className="min-h-touch-min rounded-xl border border-border px-4 text-start text-body font-semibold hover:bg-bg"
              >
                {t(`chat.muteFor.${k}`)}
              </button>
            ))
          )}
          <p className="text-caption text-text-secondary">{t('chat.muteHint')}</p>
        </div>
      </Dialog>
    </FieldShell>
  );
}
