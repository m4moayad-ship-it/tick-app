import type { Role } from '@/demo/types';

/**
 * قواعد الدخول. الرمز والمدة من supabase/config.toml ([auth.email] otp_length و otp_expiry)،
 * والحد الأدنى لكلمة السر من [auth] minimum_password_length — الثلاثة لازم تطابق هنا.
 */
export const AUTH_RULES = {
  codeLength: 6,
  codeMinutes: 5,
  resendSeconds: 60,
  passwordMin: 8,
  passwordMax: 72,
} as const;

/** الانضمام بدعوة يترك الإيميل هنا لشاشة الدخول بدل الرابط (لا بيانات شخصية في عنوان الصفحة). */
export const LOGIN_EMAIL_KEY = 'tick.login.email';

/** ما تحتاجه الواجهة بعد أي دخول ناجح. */
export interface SessionInfo {
  role: string | null;
  demoPerson: string | null;
  needsConsent: boolean;
  /** حساب جديد لم يجب أسئلة الملف بعد. */
  needsProfile: boolean;
}

/** الصفحة الأولى لكل دور بعد الدخول (ملف عادي لا مكوّن عميل، فيستخدمه مسار الرجوع من Google). */
export const HOME_BY_ROLE: Record<Role, string> = {
  worker: '/m/tasks',
  supervisor: '/m/team',
  warehouse_keeper: '/m/requests',
  branch_manager: '/m/overview',
  owner: '/m/overview',
  auditor: '/m/overview',
};

export function homeFor(role: string | null | undefined): string {
  return HOME_BY_ROLE[(role ?? 'worker') as Role] ?? '/m/tasks';
}

/**
 * الوجهة بعد أي دخول: أسئلة الملف أولاً، ثم بلا شركة إلى "ابدأ" (أنشئ شركتك أو انضم)
 * إلا إذا جاء من رابط دعوة، ثم تمهيد الأذونات، ثم الصفحة الأولى للدور.
 */
export function routeAfterSignIn(s: SessionInfo, next: string | null): string {
  if (s.needsProfile) return `/start/profile${next ? `?next=${encodeURIComponent(next)}` : ''}`;
  const target = s.role ? (next ?? homeFor(s.role)) : next?.startsWith('/join/') ? next : '/start';
  return s.needsConsent ? `/welcome?next=${encodeURIComponent(target)}` : target;
}

/** يرتّب الإيميل للمقارنة والإرسال: بلا مسافات وبحروف صغيرة، أو null إن لم يكن إيميلاً. */
export function normalizeEmail(input: string): string | null {
  const email = input.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email) ? email : null;
}

/** كلمة السر: الطول فقط (لا شروط رموز تدفع الناس لكتابتها على ورقة). 72 حد bcrypt. */
export function passwordProblem(password: string): 'short' | 'long' | null {
  if (password.length < AUTH_RULES.passwordMin) return 'short';
  if (new TextEncoder().encode(password).length > AUTH_RULES.passwordMax) return 'long';
  return null;
}

/**
 * وجهة "next" بعد الدخول: مسار داخلي فقط بلا بادئة اللغة (الموجّه يضيفها)، وإلا null.
 * يمنع إعادة التوجيه لموقع آخر (//evil.com، /\evil.com، https://…).
 */
export function safeNext(raw: string | null | undefined): string | null {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return null;
  let url: URL;
  try {
    url = new URL(raw, 'http://tick.invalid');
  } catch {
    return null;
  }
  if (url.origin !== 'http://tick.invalid') return null;
  const path = url.pathname.replace(/^\/(ar|en|ur|bn|id)(?=\/|$)/, '') || '/';
  // بعد حل ".." قد يصير المسار //موقع-آخر، فنفحص مرة ثانية
  if (path === '/' || path.startsWith('//') || path.startsWith('/login')) return null;
  return path + url.search;
}

/** وصف مختصر للجهاز من user-agent، لقائمة الأجهزة في "حسابي". */
export function deviceLabel(ua: string): string {
  const os = /Android/i.test(ua)
    ? 'Android'
    : /iPhone|iPad|iOS/i.test(ua)
      ? 'iOS'
      : /Windows/i.test(ua)
        ? 'Windows'
        : /Mac OS/i.test(ua)
          ? 'macOS'
          : /Linux/i.test(ua)
            ? 'Linux'
            : 'Device';
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Chrome\//.test(ua)
      ? 'Chrome'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Safari\//.test(ua)
          ? 'Safari'
          : 'Browser';
  return `${os} · ${browser}`;
}
