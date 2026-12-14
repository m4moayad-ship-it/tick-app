'use client';

import { uuidv7 } from '@tick/domain';
import { liveQuery } from 'dexie';
import { useEffect, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { taskError, type TaskError } from '@/lib/task-errors';
import { localDb, type OpName, type OpScope, type OutboxOp, type StoredBlob } from './db';
import { flushOutbox, type FlushReport } from './flush';
import { SYNC_TAG, WARM_MESSAGE } from './shared';

/** حدث تبثه الصفحة بعد مزامنة ناجحة، لتعيد الشاشات تحميل ما تغيّر */
export const SYNCED_EVENT = 'tick:synced';

export type NewBlob = Omit<StoredBlob, 'id'>;
export type OpResult<T> =
  | { data: T; queued: false; error: null }
  | { data: null; queued: true; error: null }
  | { data: null; queued: false; error: { code: TaskError; fields?: Record<string, string> } };

/** انقطاع لا رفض: لا وصول للخادم أصلاً */
export function isNetworkError(e: { message?: string; code?: string } | null | undefined): boolean {
  if (!e) return false;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  return !e.code && /fetch|network|load failed|timed? ?out|connection/i.test(e.message ?? '');
}

async function store(
  user: string,
  op: OpName,
  args: Record<string, unknown>,
  scope: OpScope,
  blobs: NewBlob[],
  key: string,
  clientAt: string,
) {
  const db = localDb();
  if (!db) throw new Error('offline_storage_unavailable');
  const ids = blobs.map(() => crypto.randomUUID());
  await db.transaction('rw', db.outbox, db.blobs, async () => {
    await db.blobs.bulkAdd(blobs.map((b, i) => ({ ...b, id: ids[i]! })));
    await db.outbox.add({
      key,
      user,
      op,
      args,
      clientAt,
      blobs: ids,
      scope,
      status: 'pending',
      attempts: 0,
      createdAt: Date.now(),
    });
  });
  void requestSync(user);
}

/**
 * تنفيذ عملية قابلة للتأجيل: مباشرة إن وُجد اتصال، وإلا (أو انقطع أثناءها) تُحفظ في الصندوق الصادر بنفس المفتاح.
 * الرد الضائع لا يكرر شيئاً: الخادم ينفّذ المفتاح مرة واحدة.
 */
export async function runOp<T = unknown>(p: {
  user: string;
  op: OpName;
  args: Record<string, unknown>;
  scope: OpScope;
  blobs?: NewBlob[];
}): Promise<OpResult<T>> {
  const key = uuidv7();
  const clientAt = new Date().toISOString();
  const blobs = p.blobs ?? [];
  const queue = async (): Promise<OpResult<T>> => {
    await store(p.user, p.op, p.args, p.scope, blobs, key, clientAt);
    return { data: null, queued: true, error: null };
  };
  if (typeof navigator !== 'undefined' && !navigator.onLine) return queue();

  const db = supabaseBrowser();
  for (const b of blobs) {
    const up = await db.storage
      .from(b.bucket)
      .upload(b.path, b.blob, { contentType: b.contentType, upsert: false })
      .catch((e: unknown) => ({ error: { message: String(e) } }));
    if (!up.error || /already exists|Duplicate/i.test(up.error.message)) continue;
    if (isNetworkError(up.error)) return queue();
    return { data: null, queued: false, error: { code: 'failed' } };
  }
  const { data, error } = await (
    db.rpc as unknown as (
      f: string,
      a: Record<string, unknown>,
    ) => Promise<{
      data: { result: T } | null;
      error: { message: string; code?: string; hint?: string | null } | null;
    }>
  )('offline_apply', { p_key: key, p_op: p.op, p_args: p.args, p_client_at: clientAt }).catch(
    (e: unknown) => ({ data: null, error: { message: String(e) } }),
  );
  if (error) {
    if (isNetworkError(error)) return queue();
    return { data: null, queued: false, error: taskError(error)! };
  }
  return { data: (data?.result ?? null) as T, queued: false, error: null };
}

/** يطلب الإرسال: الآن إن وُجد اتصال، وBackground Sync ليرسل عامل الخدمة ولو أُغلق التطبيق (أندرويد) */
export async function requestSync(user: string): Promise<FlushReport | null> {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    await (
      reg as
        | (ServiceWorkerRegistration & { sync?: { register(tag: string): Promise<void> } })
        | undefined
    )?.sync?.register(SYNC_TAG);
  } catch {
    // آيفون ومتصفحات بلا Background Sync: نرسل عند فتح التطبيق وعودة الاتصال
  }
  if (!navigator.onLine) return null;
  const report = await flushOutbox(user);
  if (report.sent || report.rejected)
    window.dispatchEvent(new CustomEvent(SYNCED_EVENT, { detail: report }));
  return report;
}

/** عمليات هذا الشخص في الصندوق الصادر، حيّة (تتحدث عند الإضافة والإرسال، حتى من عامل الخدمة) */
export function useOutbox(user: string | null | undefined): OutboxOp[] {
  const [ops, setOps] = useState<OutboxOp[]>([]);
  useEffect(() => {
    const db = localDb();
    if (!db || !user) return;
    const sub = liveQuery(() => db.outbox.where('user').equals(user).sortBy('id')).subscribe({
      next: setOps,
      error: () => setOps([]),
    });
    return () => sub.unsubscribe();
  }, [user]);
  return user ? ops : [];
}

/** إعادة إرسال عملية رفضها الخادم (بعد أن يعالج الشخص السبب) */
export async function retryOp(op: OutboxOp) {
  await localDb()?.outbox.update(op.id!, { status: 'pending', error: undefined, hint: null });
  void requestSync(op.user);
}

/** تجاهل عملية مرفوضة (لا تُرسل أبداً) */
export async function discardOp(op: OutboxOp) {
  const db = localDb();
  if (!db) return;
  await db.transaction('rw', db.outbox, db.blobs, async () => {
    await db.outbox.delete(op.id!);
    await db.blobs.bulkDelete(op.blobs);
  });
}

/** صورة معلّقة لم تُرفع بعد، لعرضها من الجهاز */
export async function pendingBlobUrl(path: string): Promise<string | null> {
  const row = await localDb()
    ?.blobs.filter((b) => b.path === path)
    .first();
  return row ? URL.createObjectURL(row.blob) : null;
}

/** يطلب من عامل الخدمة تجهيز هذه الشاشات لتفتح بلا اتصال (مهامي، محادثاتي) */
export function warmPages(paths: string[]) {
  if (typeof navigator === 'undefined' || !navigator.onLine || !paths.length) return;
  const locale = /^\/(ar|en|ur|bn|id)\//.exec(location.pathname)?.[1] ?? 'ar';
  navigator.serviceWorker?.controller?.postMessage({
    type: WARM_MESSAGE,
    urls: paths.map((p) => `/${locale}${p}`),
  });
}
