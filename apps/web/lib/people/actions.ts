'use server';

import { z } from 'zod';
import { normalizePhone } from '@tick/domain';
import { normalizeEmail } from '@/lib/auth/rules';
import { decodeClaims } from '@/lib/supabase/claims';
import { supabaseAdmin, supabaseServer } from '@/lib/supabase/server';

// الملكية لا تُمنح بالاستيراد (تُمنح بالترقية أو نقل الملكية)
const ROLE_KEYS = [
  'branch_manager',
  'supervisor',
  'worker',
  'warehouse_keeper',
  'auditor',
] as const;

// ملف 'use server' يصدّر دوالاً غير متزامنة فقط؛ المخطط داخلي
const ImportRowSchema = z.object({
  name: z.string().trim().min(2).max(80),
  // الجوال معلومة اختيارية في الملف؛ الدخول بالإيميل
  phone: z.string().trim().optional().default(''),
  email: z.email(),
  role: z.enum(ROLE_KEYS),
  siteId: z.uuid(),
  locale: z.enum(['ar', 'en', 'ur', 'bn', 'id']).default('ar'),
});
export type ImportRow = z.infer<typeof ImportRowSchema>;

export type RowResult =
  | { row: number; ok: true }
  | { row: number; ok: false; error: 'invalid' | 'phone' | 'duplicate' | 'failed' };

/** يتأكد أن المستدعي يدعو الموظفين في شركته النشطة (النطاق تفرضه team_add_member)، ويعيد معرّف الشركة. */
async function requirePeopleManager() {
  const supabase = await supabaseServer();
  const { data: can } = await supabase.rpc('i_can', { perm: 'people.invite' });
  const { data: session } = await supabase.auth.getSession();
  const companyId = session.session
    ? decodeClaims(session.session.access_token)?.company_id
    : undefined;
  if (!can || !companyId) return null;
  return { supabase, companyId };
}

/**
 * يوجد الشخص بإيميله أو ينشئه (الاستيراد من Excel؛ ويسأله التطبيق أسئلة الملف عند أول دخول).
 * الإيميل هو المعرّف؛ حساب موجود لا يُعدّل ملفه من هنا.
 */
async function ensureUser(row: {
  name: string;
  phone: string | null;
  email: string;
  locale: string;
}) {
  const admin = supabaseAdmin();
  const { data: existing } = await admin.rpc('user_id_for_email', { p_email: row.email });
  if (existing) return { id: existing, created: false };
  const { data, error } = await admin.auth.admin.createUser({
    email: row.email,
    email_confirm: true,
  });
  if (error || !data.user) return null;
  const { error: pErr } = await admin.from('profiles').insert({
    id: data.user.id,
    full_name: { ar: row.name, en: row.name },
    phone: row.phone,
    locale: row.locale,
  });
  if (pErr) {
    await admin.auth.admin.deleteUser(data.user.id);
    return null;
  }
  return { id: data.user.id, created: true };
}

/** استيراد الموظفين من Excel: صف لكل شخص، ونتيجة لكل صف. */
export async function importPeople(
  rows: unknown[],
): Promise<{ ok: false } | { ok: true; results: RowResult[] }> {
  const ctx = await requirePeopleManager();
  if (!ctx) return { ok: false };
  const { data: roles } = await ctx.supabase.from('roles').select('id, key');
  const { data: sites } = await ctx.supabase.from('sites').select('id');
  const siteIds = new Set((sites ?? []).map((s) => s.id));

  const results: RowResult[] = [];
  for (const [i, raw] of rows.slice(0, 500).entries()) {
    const parsed = ImportRowSchema.safeParse(raw);
    if (!parsed.success || !siteIds.has(parsed.data.siteId)) {
      results.push({ row: i + 1, ok: false, error: 'invalid' });
      continue;
    }
    const phone = parsed.data.phone ? normalizePhone(parsed.data.phone) : null;
    if (parsed.data.phone && !phone) {
      results.push({ row: i + 1, ok: false, error: 'phone' });
      continue;
    }
    const user = await ensureUser({
      ...parsed.data,
      email: normalizeEmail(parsed.data.email) ?? parsed.data.email,
      phone,
    });
    if (!user) {
      results.push({ row: i + 1, ok: false, error: 'failed' });
      continue;
    }
    const roleId = roles?.find((r) => r.key === parsed.data.role)?.id;
    // العضوية بجلسة المدير نفسه عبر دالة القاعدة: النطاق ومنع التصعيد والمقاعد، والتدقيق يسجّل اسمه
    const { error } = await ctx.supabase.rpc('team_add_member', {
      p_user: user.id,
      p_site: parsed.data.siteId,
      p_role: roleId!,
    });
    results.push(
      error
        ? { row: i + 1, ok: false, error: error.code === '23505' ? 'duplicate' : 'failed' }
        : { row: i + 1, ok: true },
    );
  }
  return { ok: true, results };
}
