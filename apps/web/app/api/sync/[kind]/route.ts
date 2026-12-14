import { supabaseServer } from '@/lib/supabase/server';
import { taskError } from '@/lib/task-errors';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };
const OPS = new Set([
  'task_register_photo',
  'task_complete_step',
  'task_submit',
  'chat_send',
  'attendance_check_in',
  'attendance_check_out',
  'attendance_request',
  'asset_report',
  'task_comment_add',
]);
const BUCKETS = new Set(['task-photos', 'chat-photos', 'attendance-photos']);
const MAX_BYTES = 8 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: NO_STORE });

/** أخطاء مؤقتة من Postgres (اتصال، تعارض، موارد): يعاد إرسالها لاحقاً بدل رفضها */
const TRANSIENT = /^(08|40|53|57)/;

/**
 * مسار المزامنة: يستقبل عمليات الصندوق الصادر من الصفحة أو عامل الخدمة بجلسة المستخدم (RLS)،
 * ولا ينفّذ عملية إلا لصاحبها. op ← public.offline_apply (مرة واحدة لكل مفتاح)، blob ← رفع الصورة لمخزنها.
 * 200 تم · 401 لا جلسة أو جلسة شخص آخر · 422 رفضها الخادم بسبب · 503 أعد لاحقاً.
 */
export async function POST(request: Request, ctx: { params: Promise<{ kind: string }> }) {
  const { kind } = await ctx.params;
  const supabase = await supabaseServer();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return json({ code: 'auth' }, 401);

  if (kind === 'op') {
    const body = (await request.json().catch(() => null)) as {
      user?: string;
      key?: string;
      op?: string;
      args?: Record<string, unknown>;
      clientAt?: string;
    } | null;
    if (!body || body.user !== auth.user.id) return json({ code: 'auth' }, 401);
    if (!body.key || !UUID.test(body.key) || !body.op || !OPS.has(body.op))
      return json({ code: 'unknown_operation' }, 422);
    const clientAt =
      body.clientAt && !Number.isNaN(Date.parse(body.clientAt)) ? body.clientAt : null;
    const { data, error } = await (
      supabase.rpc as unknown as (
        f: string,
        a: Record<string, unknown>,
      ) => Promise<{
        data: { result: unknown } | null;
        error: { message: string; code?: string; hint?: string | null } | null;
      }>
    )('offline_apply', {
      p_key: body.key,
      p_op: body.op,
      p_args: body.args ?? {},
      p_client_at: clientAt,
    });
    if (!error) return json({ result: data?.result ?? null });
    if (TRANSIENT.test(error.code ?? '') || !error.code) return json({ code: 'retry' }, 503);
    const mapped = taskError(error)!;
    return json({ code: mapped.code, hint: error.hint ?? null }, 422);
  }

  if (kind === 'blob') {
    const form = await request.formData().catch(() => null);
    const file = form?.get('file');
    const bucket = String(form?.get('bucket') ?? '');
    const path = String(form?.get('path') ?? '');
    if (!form || form.get('user') !== auth.user.id) return json({ code: 'auth' }, 401);
    if (
      !(file instanceof File) ||
      !BUCKETS.has(bucket) ||
      !path ||
      path.includes('..') ||
      file.size > MAX_BYTES
    )
      return json({ code: 'invalid_path' }, 422);
    const up = await supabase.storage
      .from(bucket)
      .upload(path, file, { contentType: file.type, upsert: false });
    if (!up.error) return json({ ok: true });
    // رُفع في محاولة سابقة انقطع ردها
    const status = Number((up.error as { statusCode?: string | number }).statusCode ?? 0);
    if (status === 409 || /already exists|Duplicate/i.test(up.error.message))
      return json({ ok: true });
    if (status === 403 || /row-level security|Unauthorized/i.test(up.error.message))
      return json({ code: 'not_allowed' }, 422);
    return json({ code: 'retry' }, 503);
  }

  return json({ code: 'unknown_operation' }, 404);
}
