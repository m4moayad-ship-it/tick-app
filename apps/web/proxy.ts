import { createServerClient } from '@supabase/ssr';
import createMiddleware from 'next-intl/middleware';
import { NextResponse, type NextRequest } from 'next/server';
import { routing } from './i18n/routing';
import { decodeClaims } from './lib/supabase/claims';

const intl = createMiddleware(routing);

/** صفحات التطبيق تحتاج جلسة؛ الدخول والعرض والتعريف مفتوحة. */
const PROTECTED = /^\/(ar|en|ur|bn|id)\/(m|console|start|platform)(\/|$)/;
/** صفحات تحتاج شركة نشطة في الرمز؛ الحساب الجديد يذهب إلى "ابدأ". */
const NEEDS_COMPANY = /^\/(ar|en|ur|bn|id)\/(m|console)(\/|$)/;

export default async function proxy(req: NextRequest) {
  const res = intl(req);
  // إعادة توجيه اللغة لها الأولوية
  if (res.headers.get('location')) return res;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return res;

  // يجدد رمز الدخول القصير (10 دقائق) ويكتب الكوكيز الجديدة في الرد
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) =>
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, options)),
    },
  });
  const { data } = await supabase.auth.getUser();

  const path = req.nextUrl.pathname;
  if (!data.user && PROTECTED.test(path)) {
    const locale = path.split('/')[1] ?? routing.defaultLocale;
    const to = new URL(`/${locale}/login`, req.url);
    to.searchParams.set('next', path);
    return NextResponse.redirect(to);
  }
  if (data.user && NEEDS_COMPANY.test(path)) {
    const { data: s } = await supabase.auth.getSession();
    if (s.session && !decodeClaims(s.session.access_token)?.company_id) {
      const locale = path.split('/')[1] ?? routing.defaultLocale;
      return NextResponse.redirect(new URL(`/${locale}/start`, req.url));
    }
  }
  return res;
}

export const config = {
  // كل الصفحات ما عدا الواجهات البرمجية وملفات Next والملفات الثابتة وعامل الخدمة.
  matcher: ['/((?!api|_next|_vercel|sw\\.js|swe-worker|icons|.*\\..*).*)'],
};
