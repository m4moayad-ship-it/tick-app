import { LOCALES, type Locale } from '@tick/i18n';
import { NextResponse, type NextRequest } from 'next/server';
import { oauthErrorCode } from '@/lib/auth/errors';
import { routeAfterSignIn, safeNext } from '@/lib/auth/rules';
import { finishSignIn } from '@/lib/auth/session';
import { supabaseServer } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/**
 * الرجوع من Google (والتسجيل به): يبدّل رمز التفويض بجلسة (PKCE، المتحقق محفوظ في كوكي المتصفح)،
 * ثم يسجّل الجهاز ويوجّه للصفحة الأولى للدور أو لشاشة الموافقة. أي خطأ يرجع لشاشة الدخول برمزه.
 */
export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const raw = params.get('locale');
  const locale: Locale = (LOCALES as readonly string[]).includes(raw ?? '')
    ? (raw as Locale)
    : 'ar';
  const next = safeNext(params.get('next'));
  // عنوان الطلب كما وصل للمتصفح (Host)، لا عنوان ربط الخادم (0.0.0.0 في التطوير)
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? req.nextUrl.host;
  const proto = req.headers.get('x-forwarded-proto') ?? req.nextUrl.protocol.replace(':', '');
  const origin = `${proto}://${host}`;
  const to = (path: string) => NextResponse.redirect(new URL(`/${locale}${path}`, origin));
  const back = (error: string) => {
    const url = new URL(`/${locale}/login`, origin);
    url.searchParams.set('error', error);
    if (next) url.searchParams.set('next', next);
    return NextResponse.redirect(url);
  };

  const code = params.get('code');
  if (!code) return back(oauthErrorCode(params.get('error_code'), params.get('error_description')));

  const supabase = await supabaseServer();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return back(oauthErrorCode(error.code ?? null, error.message));

  const session = await finishSignIn(supabase, locale);
  if (!session) return back('google_failed');
  return to(routeAfterSignIn(session, next));
}
