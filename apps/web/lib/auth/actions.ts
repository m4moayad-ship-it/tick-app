'use server';

import { decodeClaims } from '@/lib/supabase/claims';
import { supabaseAdmin, supabaseServer } from '@/lib/supabase/server';
import type { SessionInfo } from './rules';
import { finishSignIn } from './session';

/**
 * إجراءات الجلسة على الخادم. الدخول نفسه (كلمة السر، الرمز، Google) يحصل من المتصفح مباشرة إلى
 * Supabase Auth (lib/auth/browser.ts) حتى تُحسب حدود المحاولات لعنوان كل شخص لا لعنوان الخادم.
 */
export type ActionError = 'rate_limited' | 'not_demo' | 'unavailable';
export type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: ActionError };

/** يكمل الدخول بعد نجاحه في المتصفح: تسجيل الجهاز والتدقيق، والدور، والحاجة للموافقة. */
export async function completeSignIn(
  locale?: string,
): Promise<ActionResult<{ session: SessionInfo }>> {
  const session = await finishSignIn(await supabaseServer(), locale);
  return session ? { ok: true, session } : { ok: false, error: 'unavailable' };
}

/**
 * دخول العرض بضغطة: مسموح فقط لحسابات كل عضوياتها في شركات عرض (is_demo).
 * أي حساب في شركة حقيقية يُرفض حتى لو عرف أحد معرّفه.
 */
export async function demoSignIn(
  demoPerson: string,
): Promise<ActionResult<{ session: SessionInfo }>> {
  if (!/^[a-z]-[a-z]+$/.test(demoPerson)) return { ok: false, error: 'not_demo' };
  const admin = supabaseAdmin();
  // حساب الشخص من القاعدة مباشرة، وفقط إن كانت كل عضوياته في شركات عرض (أي عدد من المستخدمين)
  const { data: found, error: findError } = await admin.rpc('demo_person_user', {
    p_person: demoPerson,
  });
  if (findError) return { ok: false, error: 'unavailable' };
  const user = found?.[0];
  if (!user?.email) return { ok: false, error: 'not_demo' };

  // للمستخدم رابط واحد صالح في كل لحظة: لو دخل اثنان بنفس حساب العرض معاً يُلغي رابطُ الثاني رابطَ الأول،
  // فنعيد المحاولة برابط جديد بدل أن يرى العارض خطأ
  const supabase = await supabaseServer();
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 200 + Math.random() * 600));
    const { data: link, error: linkError } = await admin.auth.admin.generateLink({
      type: 'magiclink',
      email: user.email,
    });
    if (linkError || !link.properties?.hashed_token) continue;
    const { error } = await supabase.auth.verifyOtp({
      type: 'magiclink',
      token_hash: link.properties.hashed_token,
    });
    if (!error) {
      const session = await finishSignIn(supabase);
      if (session) return { ok: true, session };
    }
  }
  return { ok: false, error: 'unavailable' };
}

export async function signOut(): Promise<ActionResult> {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getSession();
  const sessionId = data.session ? decodeClaims(data.session.access_token)?.session_id : undefined;
  if (sessionId) {
    const { data: device } = await supabase
      .from('devices')
      .select('id')
      .eq('session_id', sessionId)
      .is('revoked_at', null)
      .maybeSingle();
    if (device) await supabase.rpc('revoke_device', { p_device: device.id });
  }
  await supabase.auth.signOut({ scope: 'local' });
  return { ok: true };
}

/** تبديل الفرع أو الدور (البرومبت §4): يحفظ العضوية المفضلة ثم يجدد الرمز لتتغير المطالبات. */
export async function switchMembership(
  membershipId: string,
): Promise<ActionResult<{ session: SessionInfo }>> {
  const supabase = await supabaseServer();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, error: 'unavailable' };
  const { error } = await supabase.from('user_preferences').upsert({
    user_id: auth.user.id,
    active_membership_id: membershipId,
    updated_at: new Date().toISOString(),
  });
  if (error) return { ok: false, error: 'unavailable' };
  const { data, error: refreshError } = await supabase.auth.refreshSession();
  if (refreshError || !data.session) return { ok: false, error: 'unavailable' };
  const claims = decodeClaims(data.session.access_token);
  return {
    ok: true,
    session: {
      role: claims?.app_role ?? null,
      demoPerson: claims?.app_metadata?.demo_person ?? null,
      needsConsent: false,
      needsProfile: false,
    },
  };
}

export async function recordConsent(
  kind: 'notifications' | 'camera' | 'location' | 'data_processing',
  granted: boolean,
): Promise<ActionResult> {
  const supabase = await supabaseServer();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, error: 'unavailable' };
  const { error } = await supabase
    .from('consents')
    .insert({ user_id: auth.user.id, kind, granted });
  return error ? { ok: false, error: 'unavailable' } : { ok: true };
}

/**
 * إعادة ضبط العرض: من شاشة "ادخل كـ…"، بمفتاح الخادم، وشركات العرض فقط.
 * القاعدة تسمح بمرة كل 10 دقائق من الزر (والمؤقت الليلي يعيد الضبط كل ليلة بلا حد).
 */
export async function resetDemo(): Promise<
  { ok: true } | { ok: false; error: ActionError; nextAt?: string }
> {
  const { data, error } = await supabaseAdmin().rpc('demo_reset', { p_force: false });
  if (error) return { ok: false, error: 'unavailable' };
  const res = data as { ok: boolean; reason?: string; next_at?: string };
  if (!res.ok) return { ok: false, error: 'rate_limited', nextAt: res.next_at };
  return { ok: true };
}
