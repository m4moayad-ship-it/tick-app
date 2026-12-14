/** أخطاء الدخول كما تراها الواجهة (نصوصها في login.errors). */
export type AuthErrorCode =
  | 'invalid_email'
  | 'already_registered'
  | 'wrong_password'
  | 'wrong_code'
  | 'rate_limited'
  | 'weak_password'
  | 'same_password'
  | 'google_no_account'
  | 'google_failed'
  | 'not_demo'
  | 'unavailable';

/** شكل خطأ Supabase Auth الذي نحتاجه (AuthError فيه code و status). */
export interface AuthLikeError {
  code?: string;
  status?: number;
  name?: string;
}

/**
 * يحوّل خطأ Supabase Auth لرمز الواجهة. لا نفرّق بين "الإيميل غير مسجل" و"كلمة السر خطأ"
 * (رسالة واحدة) حتى لا تكشف الشاشة من عنده حساب.
 */
export function authErrorCode(error: AuthLikeError | null | undefined): AuthErrorCode | null {
  if (!error) return null;
  if (error.status === 429 || error.code?.startsWith('over_')) return 'rate_limited';
  switch (error.code) {
    case 'invalid_credentials':
    case 'user_not_found':
    case 'user_banned':
      return 'wrong_password';
    // Supabase يرد بنفس الرمز للرمز الخطأ والمنتهي
    case 'otp_expired':
    case 'bad_code_verifier':
      return 'wrong_code';
    case 'weak_password':
      return 'weak_password';
    case 'same_password':
      return 'same_password';
    case 'email_address_invalid':
    case 'validation_failed':
      return 'invalid_email';
    case 'signup_disabled':
      return 'google_no_account';
  }
  return 'unavailable';
}

/**
 * طلب رمز لإيميل غير مسجل يرجع خطأ "التسجيل مقفل" (التسجيل الذاتي يفتح في المرحلة 14).
 * نعامله كنجاح: نفس الرد سواء كان الإيميل مسجلاً أم لا.
 */
export function isUnknownEmailOnSend(error: AuthLikeError | null | undefined): boolean {
  return error?.code === 'otp_disabled' || error?.code === 'signup_disabled';
}

/** خطأ الرجوع من Google (معاملات الرابط error و error_code) إلى رمز الواجهة. */
export function oauthErrorCode(
  errorCode: string | null,
  description: string | null,
): AuthErrorCode {
  if (errorCode === 'signup_disabled' || /signups? not allowed/i.test(description ?? ''))
    return 'google_no_account';
  return 'google_failed';
}
