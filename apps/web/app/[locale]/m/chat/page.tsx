'use client';

import type { Tables } from '@tick/db-types';
import type { Locale } from '@tick/i18n';
import {
  BellOff,
  Building2,
  ClipboardList,
  MessageSquarePlus,
  RotateCw,
  TriangleAlert,
  Users,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { useConversationTitle, useSystemText } from '@/components/field/chat-bits';
import { FieldShell } from '@/components/field/field-shell';
import { Illustration } from '@/components/illustrations';
import { useSession } from '@/components/session-provider';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { SearchInput } from '@/components/ui/forms';
import { Avatar, Counter, InlineAlert, Skeleton, StateMessage } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { Link, useRouter } from '@/i18n/navigation';
import { useChatDirectory, useInbox, type InboxRow } from '@/lib/chat';
import { useFmt, useNow } from '@/lib/format';
import { rpc } from '@/lib/tasks';
import { useDb } from '@/lib/use-db';

const KIND_ICON = {
  site: Building2,
  department: Users,
  task: ClipboardList,
  direct: null,
} as const;

/** المحادثات (البرومبت §10.7.12) من القاعدة: الموقع والقسم والمهام والمباشرة، مرتبة بآخر رسالة */
export default function ChatListPage() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const now = useNow(60_000);
  const router = useRouter();
  const { session } = useSession();
  const me = session?.claims.sub ?? null;
  const inbox = useInbox();
  const dir = useChatDirectory();
  const title = useConversationTitle();
  const systemText = useSystemText();
  const taskIds = (inbox.data ?? []).filter((c) => c.task_id).map((c) => c.task_id!);
  const tasks = useDb<Array<Pick<Tables<'tasks'>, 'id' | 'code' | 'title' | 'status'>>>(
    taskIds.length ? `chat-tasks:${taskIds.sort().join(',')}` : null,
    (db) => db.from('tasks').select('id, code, title, status').in('id', taskIds),
  );
  const [picking, setPicking] = useState(false);
  const [q, setQ] = useState('');

  const rows = [...(inbox.data ?? [])].sort((a, b) =>
    (b.last_message_at ?? '').localeCompare(a.last_message_at ?? ''),
  );
  const taskOf = (c: InboxRow) => tasks.data?.find((x) => x.id === c.task_id) ?? null;
  const muted = (c: InboxRow) => Boolean(c.muted_until && new Date(c.muted_until) > now);
  const preview = (c: InboxRow) => {
    const m = c.last_message;
    if (!m) return t('chat.noMessages');
    if (m.kind === 'system') return systemText(m.event, m.data, dir.people);
    const who =
      m.author_id === me
        ? t('chat.you')
        : lt(
            (dir.people.get(m.author_id ?? '')?.name ?? { ar: '', en: '' }) as LocalizedText,
            locale,
          ).split(' ')[0];
    return `${who}: ${m.kind === 'photo' ? t('chat.photo') : m.kind === 'voice' ? t('comms.voice.preview') : (m.body ?? '')}`;
  };

  async function openDirect(user: string) {
    const res = await rpc<string>('chat_direct', { p_user: user });
    if (res.data) router.push(`/m/chat/${res.data}`);
  }
  const colleagues = [...dir.people.values()]
    .filter((p) => p.user_id !== me)
    .filter((p) => !q || lt(p.name as LocalizedText, locale).includes(q))
    .sort((a, b) =>
      lt(a.name as LocalizedText, locale).localeCompare(
        lt(b.name as LocalizedText, locale),
        locale,
      ),
    );

  return (
    <FieldShell
      live
      hero={
        <header className="flex items-center justify-between gap-3 pt-2">
          <h1 className="text-h1 font-bold">{t('nav.chat')}</h1>
          <Button
            size="field"
            variant="secondary"
            icon={MessageSquarePlus}
            onClick={() => setPicking(true)}
          >
            {t('chat.newDirect')}
          </Button>
        </header>
      }
    >
      {inbox.error ? (
        <InlineAlert
          tone="danger"
          icon={TriangleAlert}
          title={t('tasks.loadError')}
          action={
            <Button size="field" variant="secondary" icon={RotateCw} onClick={inbox.reload}>
              {t('common.retry')}
            </Button>
          }
        />
      ) : !inbox.data || dir.loading ? (
        <div className="flex flex-col gap-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-18 rounded-xl" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <StateMessage illustration={<Illustration name="empty-chat" />} title={t('chat.empty')} />
      ) : (
        <ul className="-mx-4 divide-y divide-border">
          {rows.map((c) => {
            const Icon = KIND_ICON[c.kind];
            const name = title(c, dir, taskOf(c));
            return (
              <li key={c.conversation_id}>
                <Link
                  href={`/m/chat/${c.conversation_id}`}
                  className="flex items-center gap-3 px-4 py-3 hover:bg-surface"
                >
                  {Icon ? (
                    <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-primary-subtle text-primary">
                      <Icon aria-hidden size={24} />
                    </span>
                  ) : (
                    <Avatar name={name} size={48} />
                  )}
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-body font-bold">{name}</span>
                      {muted(c) && (
                        <BellOff
                          aria-label={t('chat.muted')}
                          size={16}
                          className="shrink-0 text-text-tertiary"
                        />
                      )}
                    </span>
                    <span
                      className={
                        c.unread > 0
                          ? 'truncate text-label font-semibold text-text'
                          : 'truncate text-label text-text-secondary'
                      }
                    >
                      {preview(c)}
                    </span>
                  </span>
                  <span className="flex flex-col items-end gap-1.5">
                    {c.last_message_at && (
                      <span className="text-caption tabular-nums text-text-tertiary">
                        {fmt.ago(c.last_message_at, now)}
                      </span>
                    )}
                    {c.unread > 0 && (
                      <Counter
                        value={c.unread}
                        tone={muted(c) ? 'neutral' : 'primary'}
                        label={t('chat.unreadCount', { count: c.unread })}
                      />
                    )}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog
        open={picking}
        onClose={() => setPicking(false)}
        variant="sheet"
        title={t('chat.newDirect')}
        closeLabel={t('common.close')}
      >
        <div className="flex flex-col gap-3">
          <SearchInput
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('chat.searchPeople')}
            label={t('chat.searchPeople')}
          />
          <ul className="flex max-h-[50dvh] flex-col divide-y divide-border overflow-y-auto">
            {colleagues.map((p) => (
              <li key={p.user_id}>
                <button
                  type="button"
                  onClick={() => openDirect(p.user_id)}
                  className="flex min-h-touch-min w-full items-center gap-3 px-1 py-2 text-start hover:bg-bg"
                >
                  <Avatar name={lt(p.name as LocalizedText, locale)} size={40} />
                  <span className="flex flex-col">
                    <span className="text-body font-semibold">
                      {lt(p.name as LocalizedText, locale)}
                    </span>
                    <span className="text-caption text-text-secondary">
                      {t(`roles.${p.role as 'worker'}`)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </Dialog>
    </FieldShell>
  );
}
