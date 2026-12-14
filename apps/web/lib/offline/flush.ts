import { localDb, type OutboxOp, type StoredBlob } from './db';

/**
 * إرسال الصندوق الصادر بالترتيب (ARCHITECTURE §7). نفس الكود في الصفحة وفي عامل الخدمة (Background Sync)،
 * لذلك يمر عبر مسار الخادم /api/sync بكوكيز الجلسة بدل عميل Supabase في المتصفح.
 * الخادم ينفّذ كل مفتاح مرة واحدة، فإرسال العملية مرتين (الصفحة والعامل معاً، أو انقطع الرد) آمن.
 */

export type SendResult =
  | { kind: 'ok'; result?: unknown }
  /** انقطاع أو خطأ مؤقت: نتوقف ونعيد لاحقاً */
  | { kind: 'retry' }
  /** الجلسة انتهت: نتوقف حتى يدخل صاحبها */
  | { kind: 'auth' }
  /** الخادم رفضها بسبب (الخادم هو المرجع) */
  | { kind: 'rejected'; code: string; hint?: string | null };

export interface Transport {
  upload(blob: StoredBlob, user: string): Promise<SendResult>;
  apply(op: OutboxOp): Promise<SendResult>;
}

async function toResult(res: Response): Promise<SendResult> {
  if (res.ok) {
    const body = (await res.json().catch(() => ({}))) as { result?: unknown };
    return { kind: 'ok', result: body.result };
  }
  if (res.status === 401) return { kind: 'auth' };
  if (res.status === 422) {
    const body = (await res.json().catch(() => ({}))) as { code?: string; hint?: string | null };
    return { kind: 'rejected', code: body.code ?? 'failed', hint: body.hint ?? null };
  }
  return { kind: 'retry' };
}

export const httpTransport: Transport = {
  async upload(b, user) {
    const form = new FormData();
    form.set('user', user);
    form.set('bucket', b.bucket);
    form.set('path', b.path);
    form.set(
      'file',
      new File([b.blob], b.path.split('/').pop() ?? 'file', { type: b.contentType }),
    );
    try {
      return await toResult(
        await fetch('/api/sync/blob', { method: 'POST', body: form, credentials: 'same-origin' }),
      );
    } catch {
      return { kind: 'retry' };
    }
  },
  async apply(op) {
    try {
      return await toResult(
        await fetch('/api/sync/op', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            user: op.user,
            key: op.key,
            op: op.op,
            args: op.args,
            clientAt: op.clientAt,
          }),
        }),
      );
    } catch {
      return { kind: 'retry' };
    }
  },
};

export interface FlushReport {
  sent: number;
  rejected: number;
  stopped: 'network' | 'auth' | 'busy' | null;
  /** ما تغيّر، لتعيد الشاشات تحميله */
  scopes: OutboxOp['scope'][];
}

async function run(user: string, transport: Transport): Promise<FlushReport> {
  const db = localDb();
  const report: FlushReport = { sent: 0, rejected: 0, stopped: null, scopes: [] };
  if (!db) return report;
  const ops = await db.outbox
    .where('user')
    .equals(user)
    .filter((o) => o.status === 'pending')
    .sortBy('id');
  for (const op of ops) {
    let rejected: Extract<SendResult, { kind: 'rejected' }> | null = null;
    for (const blobId of op.blobs) {
      const blob = await db.blobs.get(blobId);
      if (!blob) continue; // رُفع وحُذف في محاولة سابقة
      const up = await transport.upload(blob, user);
      if (up.kind === 'retry' || up.kind === 'auth') {
        await db.outbox.update(op.id!, { attempts: op.attempts + 1 });
        report.stopped = up.kind === 'retry' ? 'network' : 'auth';
        return report;
      }
      if (up.kind === 'rejected') {
        rejected = up;
        break;
      }
    }
    const res = rejected ?? (await transport.apply(op));
    if (res.kind === 'retry' || res.kind === 'auth') {
      await db.outbox.update(op.id!, { attempts: op.attempts + 1 });
      report.stopped = res.kind === 'retry' ? 'network' : 'auth';
      return report;
    }
    if (res.kind === 'rejected') {
      // تبقى ظاهرة بشرحها حتى يعيدها صاحبها أو يتجاهلها؛ ونكمل الباقي (لكل عملية حكمها)
      await db.outbox.update(op.id!, {
        status: 'rejected',
        error: res.code,
        hint: res.hint ?? null,
        attempts: op.attempts + 1,
      });
      report.rejected++;
    } else {
      await db.transaction('rw', db.outbox, db.blobs, async () => {
        await db.outbox.delete(op.id!);
        await db.blobs.bulkDelete(op.blobs);
      });
      report.sent++;
    }
    report.scopes.push(op.scope);
  }
  return report;
}

/** يرسل عمليات هذا الشخص المعلّقة بالترتيب. نسخة واحدة تعمل في كل الجهاز (Web Locks) */
export async function flushOutbox(
  user: string,
  transport: Transport = httpTransport,
): Promise<FlushReport> {
  const locks = (globalThis.navigator as Navigator | undefined)?.locks;
  if (!locks) return run(user, transport);
  return locks.request('tick-outbox', { ifAvailable: true }, async (lock) =>
    lock ? run(user, transport) : { sent: 0, rejected: 0, stopped: 'busy' as const, scopes: [] },
  );
}

/** صاحب الجلسة الأخيرة في هذا الجهاز (عامل الخدمة يرسل عملياته فقط) */
export async function lastUser(): Promise<string | null> {
  return (await localDb()?.meta.get('user'))?.value ?? null;
}
