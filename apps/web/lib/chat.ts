'use client';

import type { Tables } from '@tick/db-types';
import { useEffect, useId, useRef, useState } from 'react';
import { useSession } from '@/components/session-provider';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useNow } from '@/lib/format';
import { rpc } from '@/lib/tasks';
import { compressImage, extensionOf } from '@/lib/image';
import { useDb } from '@/lib/use-db';

export type ChatMessage = Tables<'messages'>;
export type InboxRow = {
  conversation_id: string;
  kind: 'site' | 'department' | 'task' | 'direct';
  site_id: string | null;
  department_id: string | null;
  task_id: string | null;
  other_user: string | null;
  last_message_at: string | null;
  unread: number;
  muted_until: string | null;
  last_message: Pick<
    ChatMessage,
    'id' | 'author_id' | 'kind' | 'body' | 'event' | 'data' | 'created_at'
  > | null;
};
export type Receipt = {
  user_id: string;
  last_delivered_at: string | null;
  last_read_at: string | null;
};

/** تحديث لحظي لأي جدول بفلتر (RLS يُطبق على البث) */
function useRealtime(
  key: string | null,
  table: string,
  filter: string | undefined,
  onChange: () => void,
) {
  // اسم قناة فريد لكل استخدام (الشريط والصفحة قد يشتركان في نفس الجدول)
  const uid = useId();
  const ref = useRef(onChange);
  useEffect(() => {
    ref.current = onChange;
  });
  useEffect(() => {
    if (!key) return;
    const db = supabaseBrowser();
    const channel = db
      .channel(`${key}:${uid}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table, ...(filter ? { filter } : {}) },
        () => ref.current(),
      )
      .subscribe();
    return () => {
      void db.removeChannel(channel);
    };
  }, [key, table, filter, uid]);
}

/** صندوق المحادثات (غير المقروء، آخر رسالة، الكتم) — يتحدث مع كل رسالة جديدة في الشركة */
export function useInbox() {
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  const inbox = useDb<InboxRow[]>(co && `inbox:${co}`, (db) => db.rpc('chat_inbox') as never, {
    offline: true,
  });
  useRealtime(co && `inbox-rt:${co}`, 'messages', `company_id=eq.${co}`, inbox.reload);
  // الجهاز استلم: علامة "وصلت" للمرسلين
  useEffect(() => {
    if (co && inbox.data?.some((c) => c.unread > 0)) void rpc('chat_mark_delivered', {});
  }, [co, inbox.data]);
  return inbox;
}

export function useUnreadTotal(): number {
  const inbox = useInbox();
  const now = useNow(60_000);
  return (inbox.data ?? []).reduce(
    (n, c) => n + (c.muted_until && new Date(c.muted_until) > now ? 0 : c.unread),
    0,
  );
}

/** رسائل محادثة (آخر 200) لحظياً، وعلامات التسليم */
export function useConversation(id: string | null) {
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  const conv = useDb<Tables<'conversations'>>(
    co && id && `conv:${id}`,
    (db) => db.from('conversations').select('*').eq('id', id!).maybeSingle() as never,
    { offline: true },
  );
  const messages = useDb<ChatMessage[]>(
    co && id && `msgs:${id}`,
    async (db) => {
      const res = await db
        .from('messages')
        .select('*')
        .eq('conversation_id', id!)
        .order('id', { ascending: false })
        .limit(200);
      return { data: res.data ? [...res.data].reverse() : null, error: res.error };
    },
    { offline: true },
  );
  const receipts = useDb<Receipt[]>(
    co && id && `receipts:${id}`,
    (db) => db.rpc('chat_receipts', { p_conversation: id! }) as never,
  );
  useRealtime(id && `msgs-rt:${id}`, 'messages', `conversation_id=eq.${id}`, messages.reload);
  useRealtime(
    id && `members-rt:${id}`,
    'conversation_members',
    `conversation_id=eq.${id}`,
    receipts.reload,
  );
  return { conv, messages, receipts };
}

/** صورة في مخزن المحادثات الخاص: الشركة/المحادثة/ملف */
export async function uploadChatPhoto(
  companyId: string,
  conversationId: string,
  picked: Blob,
): Promise<string | null> {
  const file = await compressImage(picked, 'photo');
  const path = `${companyId}/${conversationId}/${crypto.randomUUID()}.${extensionOf(file)}`;
  const { error } = await supabaseBrowser()
    .storage.from('chat-photos')
    .upload(path, file, { contentType: file.type || 'image/jpeg' });
  return error ? null : path;
}

export function useChatPhotoUrl(path: string | null | undefined) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    void supabaseBrowser()
      .storage.from('chat-photos')
      .createSignedUrl(path, 3600)
      .then(({ data }) => {
        if (!cancelled) setUrl(data?.signedUrl ?? null);
      });
    return () => {
      cancelled = true;
    };
  }, [path]);
  return url;
}

/** بعد الإرسال: نطلب من الخادم إرسال إشعارات الجوال فوراً (لا ننتظر مؤقت الدقيقة) */
export function nudgePush() {
  void fetch('/api/push/dispatch', { method: 'POST', keepalive: true }).catch(() => undefined);
}

export type Person = {
  user_id: string;
  name: Record<string, string>;
  site_id: string;
  department_id: string | null;
  role: string;
};
type MemberRow = {
  user_id: string;
  site_id: string;
  department_id: string | null;
  roles: { key: string };
  profiles: { full_name: Record<string, string> };
};

/** دليل الأسماء للمحادثات: الأشخاص (بمواقعهم وأقسامهم) والمواقع والأقسام */
export function useChatDirectory() {
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  const members = useDb<MemberRow[]>(
    co && `chat-people:${co}`,
    (db) =>
      db
        .from('memberships')
        .select('user_id, site_id, department_id, roles(key), profiles(full_name)')
        .eq('company_id', co!)
        .eq('active', true) as never,
    { offline: true },
  );
  const sites = useDb<Array<Pick<Tables<'sites'>, 'id' | 'name'>>>(
    co && `chat-sites:${co}`,
    (db) => db.from('sites').select('id, name').eq('company_id', co!),
    { offline: true },
  );
  const departments = useDb<Array<Pick<Tables<'departments'>, 'id' | 'name' | 'site_id'>>>(
    co && `chat-deps:${co}`,
    (db) => db.from('departments').select('id, name, site_id').eq('company_id', co!),
    { offline: true },
  );
  const people = new Map<string, Person>();
  for (const m of members.data ?? []) {
    if (!people.has(m.user_id))
      people.set(m.user_id, {
        user_id: m.user_id,
        name: m.profiles.full_name,
        site_id: m.site_id,
        department_id: m.department_id,
        role: m.roles.key,
      });
  }
  return {
    loading: !members.data || !sites.data || !departments.data,
    people,
    members: members.data ?? [],
    sites: new Map((sites.data ?? []).map((s) => [s.id, s.name as Record<string, string>])),
    departments: new Map((departments.data ?? []).map((d) => [d.id, d])),
  };
}
