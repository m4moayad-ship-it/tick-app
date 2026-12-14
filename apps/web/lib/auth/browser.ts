'use client';

import { createClient } from '@supabase/supabase-js';
import { supabaseBrowser } from '@/lib/supabase/client';
import { completeSignIn } from './actions';
import { authErrorCode, isUnknownEmailOnSend, type AuthErrorCode } from './errors';
import { normalizeEmail, passwordProblem, type SessionInfo } from './rules';

/**
 * الدخول من المتصفح مباشرة إلى Supabase Auth: حدود المحاولات في Supabase تُحسب لعنوان كل شخص،
 * بينما لو مرّت من الخادم لاشترك كل الموظفين في عنوان خادم واحد وتوقف دخولهم معاً صباح الدوام.
 * بعد النجاح يكمل الخادم تسجيل الجهاز والتدقيق (completeSignIn).
 */
export type SignInResult = { ok: true; session: SessionInfo } | { ok: false; error: AuthErrorCode };
export type SendResult = { ok: true } | { ok: false; error: AuthErrorCode };

const fail = (error: AuthErrorCode) => ({ ok: false as const, error });

async function finish(): Promise<SignInResult> {
  const res = await completeSignIn(document.documentElement.lang || undefined);
  return res.ok ? { ok: true, session: res.session } : fail('unavailable');
}

export async function signInWithPassword(
  rawEmail: string,
  password: string,
): Promise<SignInResult> {
  const email = normalizeEmail(rawEmail);
  if (!email) return fail('invalid_email');
  if (!password) return fail('wrong_password');
  const { error } = await supabaseBrowser().auth.signInWithPassword({ email, password });
  return error ? fail(authErrorCode(error)!) : finish();
}

/** رمز دخول من 6 أرقام على الإيميل. نفس الرد سواء كان الإيميل مسجلاً أم لا. */
export async function sendSignInCode(rawEmail: string): Promise<SendResult> {
  const email = normalizeEmail(rawEmail);
  if (!email) return fail('invalid_email');
  const { error } = await supabaseBrowser().auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false },
  });
  if (!error || isUnknownEmailOnSend(error)) return { ok: true };
  return fail(authErrorCode(error)!);
}

export async function verifySignInCode(rawEmail: string, code: string): Promise<SignInResult> {
  const email = normalizeEmail(rawEmail);
  if (!email || !/^\d{6}$/.test(code)) return fail('wrong_code');
  const { error } = await supabaseBrowser().auth.verifyOtp({ email, token: code, type: 'email' });
  return error ? fail(authErrorCode(error)!) : finish();
}

/**
 * حساب جديد بكلمة سر: Supabase يرسل رمز تأكيد من 6 أرقام، ولا جلسة قبل تأكيد الإيميل.
 * إيميل مؤكد مسجل من قبل: Supabase لا يرسل شيئاً ويعيد مستخدماً بلا هويات، فنقول "مسجل من قبل".
 */
export async function signUpWithPassword(rawEmail: string, password: string): Promise<SendResult> {
  const email = normalizeEmail(rawEmail);
  if (!email) return fail('invalid_email');
  if (passwordProblem(password)) return fail('weak_password');
  const { data, error } = await supabaseBrowser().auth.signUp({ email, password });
  if (error) return fail(authErrorCode(error)!);
  if (data.user && (data.user.identities?.length ?? 0) === 0) return fail('already_registered');
  return { ok: true };
}

/** حساب جديد بلا كلمة سر: رمز على الإيميل ينشئ الحساب عند إدخاله (أو يدخل إن كان موجوداً). */
export async function sendSignUpCode(rawEmail: string): Promise<SendResult> {
  const email = normalizeEmail(rawEmail);
  if (!email) return fail('invalid_email');
  const { error } = await supabaseBrowser().auth.signInWithOtp({
    email,
    options: { shouldCreateUser: true },
  });
  return error ? fail(authErrorCode(error)!) : { ok: true };
}

/** إعادة رمز التأكيد لحساب أُنشئ بكلمة سر. */
export async function resendSignUpCode(rawEmail: string): Promise<SendResult> {
  const email = normalizeEmail(rawEmail);
  if (!email) return fail('invalid_email');
  const { error } = await supabaseBrowser().auth.resend({ type: 'signup', email });
  return error ? fail(authErrorCode(error)!) : { ok: true };
}

/** "نسيت كلمة السر": رمز من 6 أرقام على الإيميل (قالب recovery). */
export async function sendResetCode(rawEmail: string): Promise<SendResult> {
  const email = normalizeEmail(rawEmail);
  if (!email) return fail('invalid_email');
  const { error } = await supabaseBrowser().auth.resetPasswordForEmail(email);
  if (!error || isUnknownEmailOnSend(error)) return { ok: true };
  return fail(authErrorCode(error)!);
}

/**
 * يتحقق من رمز الاستعادة ثم يضع كلمة السر الجديدة. الرمز يُستخدم مرة واحدة: لو رُفضت كلمة السر بعد
 * قبول الرمز، الجلسة قائمة، فنعيد المحاولة بـ verified=true بلا رمز.
 */
export async function resetPassword(
  rawEmail: string,
  code: string,
  password: string,
  verified: boolean,
): Promise<SignInResult & { verified?: boolean }> {
  if (passwordProblem(password)) return { ...fail('weak_password'), verified };
  const db = supabaseBrowser();
  if (!verified) {
    const email = normalizeEmail(rawEmail);
    if (!email || !/^\d{6}$/.test(code)) return fail('wrong_code');
    const { error } = await db.auth.verifyOtp({ email, token: code, type: 'recovery' });
    if (error) return fail(authErrorCode(error)!);
  }
  const { error } = await db.auth.updateUser({ password });
  // نفس كلمة السر القديمة: الشخص تذكّرها، فيكمل دخوله
  if (error && authErrorCode(error) !== 'same_password')
    return { ...fail(authErrorCode(error)!), verified: true };
  return finish();
}

/** الدخول بحساب Google: يرجع إلى /api/auth/callback الذي يكمل الجلسة ثم يوجّه. */
export async function signInWithGoogle(locale: string, next: string | null): Promise<SendResult> {
  const back = new URL('/api/auth/callback', window.location.origin);
  back.searchParams.set('locale', locale);
  if (next) back.searchParams.set('next', next);
  const { error } = await supabaseBrowser().auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: back.toString(), queryParams: { prompt: 'select_account' } },
  });
  return error ? fail('google_failed') : { ok: true };
}

/**
 * "حسابي": يضع كلمة سر أول مرة، أو يغيّرها بعد التحقق من الحالية. التحقق بعميل مؤقت لا يحفظ جلسته
 * ثم يُخرج فوراً، فلا تتأثر الجلسة الحالية ولا قائمة الأجهزة.
 */
export async function changePassword(
  email: string,
  current: string | null,
  next: string,
): Promise<SendResult> {
  if (passwordProblem(next)) return fail('weak_password');
  if (current !== null) {
    const probe = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
          storageKey: 'tick-password-check',
        },
      },
    );
    const { error } = await probe.auth.signInWithPassword({ email, password: current });
    if (error) return fail(authErrorCode(error)!);
    await probe.auth.signOut({ scope: 'local' });
  }
  const { error } = await supabaseBrowser().auth.updateUser({ password: next });
  return error ? fail(authErrorCode(error)!) : { ok: true };
}
