import Dexie, { type EntityTable } from 'dexie';

/**
 * قاعدة الجهاز (IndexedDB عبر Dexie) — ARCHITECTURE §7.
 * تعمل في الصفحة وفي عامل الخدمة معاً، فلا تستورد شيئاً من React أو Next هنا.
 */

/** العمليات التي يقبلها public.offline_apply (القائمة نفسها في القاعدة) */
export type OpName =
  | 'task_register_photo'
  | 'task_complete_step'
  | 'task_submit'
  | 'chat_send'
  | 'attendance_check_in'
  | 'attendance_check_out'
  | 'attendance_request'
  | 'asset_report'
  | 'task_comment_add';

/** ما تخص العملية: للشارات في الشاشات ("بانتظار المزامنة") وقائمة المزامنة */
export type OpScope = {
  kind: 'task' | 'chat' | 'attendance' | 'asset';
  id?: string;
  position?: number;
  /** وصف قصير بلغة الشخص لقائمة المزامنة (رمز المهمة، اسم المحادثة) */
  title?: string;
  /** الخطوة فيها قيمة خارج النطاق: ستتوقف المهمة للمراجعة حين تصل */
  flag?: boolean;
};

export interface OutboxOp {
  id?: number;
  /** UUIDv7: مفتاح التنفيذ مرة واحدة في الخادم */
  key: string;
  /** صاحب العملية: لا تُرسل أبداً بجلسة شخص آخر */
  user: string;
  op: OpName;
  args: Record<string, unknown>;
  /** وقت حدوثها في الجهاز */
  clientAt: string;
  /** الملفات التي تُرفع قبلها (معرّفات في جدول blobs) */
  blobs: string[];
  scope: OpScope;
  status: 'pending' | 'rejected';
  /** رمز الرفض من الخادم (run.errors.*) */
  error?: string;
  hint?: string | null;
  attempts: number;
  createdAt: number;
}

export interface StoredBlob {
  id: string;
  bucket: 'task-photos' | 'chat-photos' | 'attendance-photos';
  path: string;
  blob: Blob;
  contentType: string;
}

export interface CacheRow {
  key: string;
  data: unknown;
  at: number;
}

export interface MetaRow {
  key: string;
  value: string;
}

export type TickDb = Dexie & {
  outbox: EntityTable<OutboxOp, 'id'>;
  blobs: EntityTable<StoredBlob, 'id'>;
  cache: EntityTable<CacheRow, 'key'>;
  meta: EntityTable<MetaRow, 'key'>;
};

let instance: TickDb | null = null;

/** null حيث لا يوجد IndexedDB (الخادم، أو تصفح خاص يمنعه) */
export function localDb(): TickDb | null {
  if (instance) return instance;
  if (typeof indexedDB === 'undefined') return null;
  const db = new Dexie('tick') as TickDb;
  db.version(1).stores({
    outbox: '++id, &key, user, status',
    blobs: 'id',
    cache: 'key',
    meta: 'key',
  });
  instance = db;
  return db;
}

/** للاختبارات فقط */
export function resetLocalDbForTests() {
  instance?.close();
  instance = null;
}
