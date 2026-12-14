'use client';

import type { Tables } from '@tick/db-types';
import { useEffect, useRef, useState } from 'react';
import { useSession } from '@/components/session-provider';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useDb } from '@/lib/use-db';

/**
 * التواصل: التعليقات وسجل المهمة، الصوت، الإعلانات، التقرير اليومي، وبطاقة أدائي.
 * القاعدة تتحقق من كل شيء (RLS ودوال ذرية)؛ هنا القراءة والاستدعاء فقط.
 */

export type TaskComment = Tables<'task_comments'>;

const COMMS_ERRORS = [
  'comment_empty',
  'reason_note_required',
  'task_closed',
  'step_not_found',
  'invalid_path',
  'voice_too_long',
  'module_disabled',
  'invalid_announcement',
  'remind_too_soon',
  'announcement_archived',
  'invalid_time',
] as const;
export type CommsError = (typeof COMMS_ERRORS)[number] | 'not_allowed' | 'offline' | 'failed';

/** استدعاء دالة في القاعدة، والخطأ رمز معروف يُترجم في الواجهة */
export async function commsRpc<T = unknown>(
  fn: string,
  args: Record<string, unknown>,
): Promise<{ data: T | null; error: CommsError | null }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine)
    return { data: null, error: 'offline' };
  try {
    const { data, error } = await (
      supabaseBrowser().rpc as unknown as (
        f: string,
        a: Record<string, unknown>,
      ) => Promise<{ data: T; error: { message: string; code?: string } | null }>
    )(fn, args);
    if (!error) return { data, error: null };
    const known = COMMS_ERRORS.find((k) => error.message.includes(k));
    return {
      data: null,
      error:
        known ??
        (error.code === '42501' || /not allowed/.test(error.message) ? 'not_allowed' : 'failed'),
    };
  } catch {
    return { data: null, error: 'failed' };
  }
}

/** تحديث لحظي لجدول بمرشّح (التعليقات، الإعلانات وقراءاتها) */
export function useRealtime(
  table: 'task_comments' | 'announcements' | 'announcement_reads',
  filter: string | null,
  onChange: () => void,
) {
  const ref = useRef(onChange);
  useEffect(() => {
    ref.current = onChange;
  });
  useEffect(() => {
    if (!filter) return;
    const db = supabaseBrowser();
    const channel = db
      .channel(`${table}:${filter}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table, filter }, () =>
        ref.current(),
      )
      .subscribe();
    return () => {
      void db.removeChannel(channel);
    };
  }, [table, filter]);
}

// ── التعليقات ───────────────────────────────────────────────────────────────────

export function useTaskComments(taskId: string | null) {
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  const comments = useDb<TaskComment[]>(
    co && taskId ? `task-comments:${taskId}` : null,
    (db) => db.from('task_comments').select('*').eq('task_id', taskId!).order('id'),
    { offline: true },
  );
  useRealtime('task_comments', taskId ? `task_id=eq.${taskId}` : null, comments.reload);
  return comments;
}

/** رابط موقّع مؤقت لملف في مخزن خاص (صور التعليقات، التسجيلات) */
export function useSignedUrl(
  bucket: 'task-photos' | 'chat-voice',
  path: string | null | undefined,
) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    void supabaseBrowser()
      .storage.from(bucket)
      .createSignedUrl(path, 3600)
      .then(({ data }) => {
        if (!cancelled) setUrl(data?.signedUrl ?? null);
      });
    return () => {
      cancelled = true;
    };
  }, [bucket, path]);
  return url;
}

/** يرفع ملفاً لمخزن خاص؛ المسار يبدأ بالشركة دائماً (سياسات التخزين) */
export async function uploadPrivate(
  bucket: 'task-photos' | 'chat-voice',
  path: string,
  blob: Blob,
): Promise<boolean> {
  const { error } = await supabaseBrowser()
    .storage.from(bucket)
    .upload(path, blob, { contentType: blob.type || 'application/octet-stream', upsert: false });
  return !error;
}

// ── الإعلانات ─────────────────────────────────────────────────────────────────

export type FeedItem = {
  id: string;
  site_id: string | null;
  title: string;
  body: string;
  urgent: boolean;
  author_id: string | null;
  created_at: string;
  read_at: string | null;
};

export type AdminItem = Omit<FeedItem, 'read_at'> & {
  archived_at: string | null;
  last_reminded_at: string | null;
  audience: number;
  reads: number;
};

export type StatusRow = {
  user_id: string;
  full_name: Record<string, string>;
  site_id: string | null;
  role_key: string | null;
  read_at: string | null;
};

export function useAnnouncementsFeed() {
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  const feed = useDb<FeedItem[]>(
    co && `ann-feed:${co}`,
    (db) => db.rpc('announcements_feed') as never,
    { offline: true },
  );
  useRealtime('announcements', co ? `company_id=eq.${co}` : null, feed.reload);
  return feed;
}

export function useAnnouncementsAdmin(archived: boolean) {
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  const list = useDb<AdminItem[]>(
    co && `ann-admin:${co}:${archived}`,
    (db) => db.rpc('announcements_admin', { p_archived: archived }) as never,
  );
  useRealtime('announcement_reads', co ? `company_id=eq.${co}` : null, list.reload);
  return list;
}

export function useCan(perm: string) {
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  return useDb<boolean>(co && `can:${perm}:${co}`, (db) => db.rpc('i_can', { perm }));
}

// ── التقرير اليومي وبطاقة أدائي ────────────────────────────────────────────────

export type DailySummary = {
  day: string;
  live: boolean;
  generated_at: string;
  tasks: {
    due: number;
    completed: number;
    on_time: number;
    late: number;
    not_started: number;
    blocked: number;
    in_progress: number;
    cancelled: number;
  };
  delay_reasons: Array<{ reason: string; count: number }>;
  block_reasons: Array<{ kind: string; count: number }>;
  attendance: { present: number; late: number; absent: number } | null;
  announcements: Array<{ id: string; title: string; audience: number; reads: number }>;
  sites: Array<{
    site_id: string;
    name: Record<string, string>;
    due: number;
    completed: number;
    on_time: number;
    late: number;
    blocked: number;
  }>;
  late_tasks: Array<{
    id: string;
    code: string;
    title: Record<string, string>;
    site_id: string;
    status: string;
    due_at: string;
    started_at: string | null;
    late_min: number;
    reason: string | null;
  }>;
};

export type Performance = {
  days_window: number;
  due: number;
  completed: number;
  on_time: number;
  completed_on_time: number;
  returned: number;
  attendance: { days: number; late_days: number; late_minutes: number } | null;
  days: Array<{ day: string; due: number; completed: number; on_time: number }>;
};

export function usePerformance(days: 7 | 30) {
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  const me = session?.claims.sub ?? null;
  return useDb<Performance>(
    co && me && `my-performance:${co}:${me}:${days}`,
    (db) => db.rpc('my_performance', { p_days: days }) as never,
    { offline: true },
  );
}
