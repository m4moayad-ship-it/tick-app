'use client';

import type { Tables } from '@tick/db-types';
import { DHASH_HEIGHT, DHASH_WIDTH, dhash, type FormField, type TaskStatus } from '@tick/domain';
import { useEffect, useRef } from 'react';
import { useSession } from '@/components/session-provider';
import { supabaseBrowser } from '@/lib/supabase/client';
import { runOp } from '@/lib/offline/outbox';
import { taskError, type TaskError } from '@/lib/task-errors';
import { useUnitLabel } from '@/lib/inventory';
import { useDb } from '@/lib/use-db';

export type TaskStep = Omit<Tables<'task_steps'>, 'form'> & { form: FormField[] };
export type TaskRequirement = Tables<'task_requirements'> & {
  items: Pick<Tables<'items'>, 'name' | 'unit_id' | 'category_id' | 'image_path'> | null;
  assets: Pick<
    Tables<'assets'>,
    'id' | 'name' | 'code' | 'kind' | 'calibration_due' | 'condition'
  > | null;
  document_types: Pick<Tables<'document_types'>, 'name'> | null;
};
export type TaskEvent = Tables<'task_events'>;
export type TaskRow = Omit<Tables<'tasks'>, 'status'> & {
  status: TaskStatus;
  task_steps: Pick<Tables<'task_steps'>, 'position' | 'status'>[];
  task_requirements: Array<
    Pick<
      Tables<'task_requirements'>,
      'kind' | 'state' | 'reason' | 'shortage' | 'item_id' | 'qty'
    > & { items: { unit_id: string } | null }
  >;
  template_versions: Pick<Tables<'template_versions'>, 'version' | 'size_unit' | 'template_id'> & {
    templates: Pick<Tables<'templates'>, 'name'>;
  };
  assignee: Pick<Tables<'profiles'>, 'id' | 'full_name'> | null;
};
export type TaskDetail = Omit<TaskRow, 'task_steps' | 'task_requirements'> & {
  task_steps: TaskStep[];
  task_requirements: TaskRequirement[];
};

const LIST_SELECT =
  '*, task_steps(position, status), task_requirements!task_requirements_company_id_task_id_fkey(kind, state, reason, shortage, item_id, qty, items(unit_id)), template_versions(version, size_unit, template_id, templates(name)), assignee:profiles!tasks_assignee_id_fkey(id, full_name)';
const DETAIL_SELECT =
  '*, task_steps(*), task_requirements!task_requirements_company_id_task_id_fkey(*, items(name, unit_id, category_id, image_path), assets!task_requirements_asset_fk(id, name, code, kind, calibration_due, condition), document_types!task_requirements_doc_fk(name)), template_versions(version, size_unit, template_id, templates(name)), assignee:profiles!tasks_assignee_id_fkey(id, full_name)';

/** الجاهزية مطفأة: متطلباتها تُعدّ مستوفاة في القاعدة ولا تظهر في الواجهة. */
const HIDE_MODULE_OFF = 'reason.is.null,reason.neq.module_off';

/** أسماء الوحدات للشركة النشطة (لعرض الكميات في البطاقات) */
export function useUnitNames() {
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  const units = useDb<Tables<'units'>[]>(
    co && `units:${co}`,
    (db) => db.from('units').select('*').eq('company_id', co!),
    { offline: true },
  );
  return useUnitLabel(units.data);
}

/**
 * تحديث لحظي (Supabase Realtime): أي تغيير على المهمة أو متطلباتها يعيد التحميل،
 * فتمتلئ الحلقة أمام الموظف لحظة صرف المستودع. RLS يُطبق على البث.
 */
export function useTaskRealtime(taskId: string | null | undefined, onChange: () => void) {
  const ref = useRef(onChange);
  useEffect(() => {
    ref.current = onChange;
  });
  useEffect(() => {
    if (!taskId) return;
    const db = supabaseBrowser();
    const channel = db
      .channel(`task:${taskId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tasks', filter: `id=eq.${taskId}` },
        () => ref.current(),
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'task_requirements',
          filter: `task_id=eq.${taskId}`,
        },
        () => ref.current(),
      )
      .subscribe();
    return () => {
      void db.removeChannel(channel);
    };
  }, [taskId]);
}

/** تحديث لحظي لجدول كامل في الشركة (طلبات النقص، لوحة المهام) */
export function useTableRealtime(
  table: 'tasks' | 'shortage_requests' | 'task_requirements',
  companyId: string | null | undefined,
  onChange: () => void,
) {
  const ref = useRef(onChange);
  useEffect(() => {
    ref.current = onChange;
  });
  useEffect(() => {
    if (!companyId) return;
    const db = supabaseBrowser();
    const channel = db
      .channel(`${table}:${companyId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table, filter: `company_id=eq.${companyId}` },
        () => ref.current(),
      )
      .subscribe();
    return () => {
      void db.removeChannel(channel);
    };
  }, [table, companyId]);
}

export const PRE_START: readonly TaskStatus[] = ['new', 'checking', 'blocked', 'ready'];

/** مهام الشركة النشطة (RLS: task.view). filter يضيّق الاستعلام (مهامي، موقع، حالة). */
export function useTasks(
  key: string | null,
  filter?: (q: ReturnType<ReturnType<typeof supabaseBrowser>['from']>) => unknown,
) {
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  return useDb<TaskRow[]>(
    co && key && `tasks:${co}:${key}`,
    (db) => {
      let q = db
        .from('tasks')
        .select(LIST_SELECT)
        .eq('company_id', co!)
        .or(HIDE_MODULE_OFF, { referencedTable: 'task_requirements' })
        .order('due_at');
      if (filter) q = filter(q as never) as typeof q;
      return q as unknown as PromiseLike<{
        data: TaskRow[] | null;
        error: { message: string } | null;
      }>;
    },
    { offline: true },
  );
}

/** مهامي: المسندة لي، أو مهام مجموعة دوري في موقعي، أو مهام مناوباتي التي لم يلتقطها أحد */
export function useMyTasks() {
  const { session } = useSession();
  const me = session?.claims.sub;
  const co = session?.company?.id ?? null;
  const membership = session?.memberships.find((m) => m.id === session.claims.membership_id);
  const shifts = useDb<Array<{ shift_id: string }>>(
    co && me ? `my-shifts:${me}:${co}` : null,
    (db) => db.from('shift_members').select('shift_id').eq('user_id', me!).eq('company_id', co!),
    { offline: true },
  );
  const shiftIds = (shifts.data ?? []).map((s) => s.shift_id);
  const pool = shiftIds.length
    ? `,and(assignee_id.is.null,assignee_shift_id.in.(${shiftIds.join(',')}))`
    : '';
  return useTasks(
    me && membership && (shifts.data || shifts.error)
      ? `mine:${me}:${membership.role_id}:${shiftIds.join('.')}`
      : null,
    (q) =>
      (q as unknown as { or: (s: string) => unknown }).or(
        `assignee_id.eq.${me},and(assignee_id.is.null,assignee_role_id.eq.${membership!.role_id},site_id.eq.${membership!.site_id})${pool}`,
      ),
  );
}

export function useTask(id: string | null) {
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  const task = useDb<TaskDetail>(
    co && id && `task:${id}`,
    (db) =>
      db
        .from('tasks')
        .select(DETAIL_SELECT)
        .eq('id', id!)
        .or(HIDE_MODULE_OFF, { referencedTable: 'task_requirements' })
        .maybeSingle() as unknown as PromiseLike<{
        data: TaskDetail | null;
        error: { message: string } | null;
      }>,
    { offline: true },
  );
  const events = useDb<TaskEvent[]>(
    co && id && `task-events:${id}`,
    (db) => db.from('task_events').select('*').eq('task_id', id!).order('id'),
    { offline: true },
  );
  return {
    task,
    events,
    reload: () => {
      task.reload();
      events.reload();
    },
  };
}

export function sortedSteps(task: Pick<TaskDetail, 'task_steps'>): TaskStep[] {
  return [...task.task_steps].sort((a, b) => a.position - b.position);
}

// ── أخطاء دوال المهام ────────────────────────────────────────────────────────
export { TASK_ERRORS, taskError, type TaskError } from '@/lib/task-errors';
export async function rpc<T = unknown>(fn: string, args: Record<string, unknown>) {
  const { data, error } = await (
    supabaseBrowser().rpc as unknown as (
      f: string,
      a: Record<string, unknown>,
    ) => Promise<{
      data: T;
      error: { message: string; code?: string; hint?: string | null } | null;
    }>
  )(fn, args);
  return { data, error: taskError(error) };
}

// ── الصور: البصمة، كشف التكرار، الرفع الخاص ─────────────────────────────────
async function sha256Hex(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function imageDhash(blob: Blob): Promise<string> {
  // createImageBitmap لا يعتمد على رسم الصفحة (يعمل حتى والتبويب في الخلفية)
  const bitmap = await createImageBitmap(blob, {
    resizeWidth: DHASH_WIDTH,
    resizeHeight: DHASH_HEIGHT,
    resizeQuality: 'medium',
  });
  const canvas = document.createElement('canvas');
  canvas.width = DHASH_WIDTH;
  canvas.height = DHASH_HEIGHT;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const px = ctx.getImageData(0, 0, DHASH_WIDTH, DHASH_HEIGHT).data;
  const gray = new Uint8Array(DHASH_WIDTH * DHASH_HEIGHT);
  for (let i = 0; i < gray.length; i++)
    gray[i] = Math.round(0.299 * px[i * 4]! + 0.587 * px[i * 4 + 1]! + 0.114 * px[i * 4 + 2]!);
  return dhash(gray);
}

export interface PhotoUpload {
  /** صاحب الصورة (الصندوق الصادر لا يرسل إلا بجلسته) */
  user: string;
  companyId: string;
  taskId: string;
  purpose: 'step' | 'final' | 'condition' | 'field' | 'signature';
  step?: number;
  dataUrl: string;
  takenAt: string;
  coords?: GeolocationCoordinates | null;
}

/**
 * يرفع الصورة المختومة إلى المخزن الخاص ويسجّلها: يرجع معرّفها وهل هي مكررة.
 * بلا اتصال: المعرّف من الجوال، والصورة تنتظر في الجهاز وتُرفع قبل الخطوة التي تشير إليها.
 */
export async function uploadTaskPhoto(
  p: PhotoUpload,
): Promise<{ id: string; duplicateOf: string | null; queued?: boolean } | { error: TaskError }> {
  const blob = await (await fetch(p.dataUrl)).blob();
  const [sha, hash] = await Promise.all([sha256Hex(blob), imageDhash(blob)]);
  const ext = blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/png' ? 'png' : 'webp';
  const id = crypto.randomUUID();
  const path = `${p.companyId}/${p.taskId}/${id}.${ext}`;
  const res = await runOp<{ id: string; duplicate_of: string | null }>({
    user: p.user,
    op: 'task_register_photo',
    args: {
      id,
      task: p.taskId,
      purpose: p.purpose,
      path,
      sha256: sha,
      dhash: hash,
      taken_at: p.takenAt,
      step: p.step ?? null,
      lat: p.coords?.latitude ?? null,
      lng: p.coords?.longitude ?? null,
      accuracy: p.coords?.accuracy ?? null,
    },
    scope: { kind: 'task', id: p.taskId, position: p.step },
    blobs: [{ bucket: 'task-photos', path, blob, contentType: blob.type }],
  });
  if (res.error) return { error: res.error.code };
  if (res.queued) return { id, duplicateOf: null, queued: true };
  return { id: res.data.id, duplicateOf: res.data.duplicate_of };
}

/** رابط مؤقت لصورة من المخزن الخاص (ساعة) */
export function usePhotoUrl(photoId: string | null | undefined) {
  return useDb<string>(photoId ? `photo:${photoId}` : null, async (db) => {
    const { data: row } = await db
      .from('task_photos')
      .select('path')
      .eq('id', photoId!)
      .maybeSingle();
    if (!row) return { data: null, error: null };
    const { data, error } = await db.storage.from('task-photos').createSignedUrl(row.path, 3600);
    return { data: data?.signedUrl ?? null, error };
  });
}

/** الموقع الحالي للختم (لا يمنع التصوير إن رُفض) */
export function currentPosition(): Promise<GeolocationCoordinates | null> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve(p.coords),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 5000, maximumAge: 60_000 },
    );
  });
}
