import 'server-only';
import { createServerClient } from '@supabase/ssr';
import type { Database } from '@tick/db-types';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { readPublicEnv } from '@/lib/env';

function requirePublicEnv() {
  const env = readPublicEnv();
  if (!env) throw new Error('Supabase is not configured. Run `pnpm env:local`.');
  return env;
}

/** عميل بجلسة المستخدم (الكوكيز). كل استعلام يمر عبر RLS. */
export async function supabaseServer() {
  const env = requirePublicEnv();
  const store = await cookies();
  return createServerClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll: () => store.getAll(),
        setAll: (list) => {
          try {
            list.forEach(({ name, value, options }) => store.set(name, value, options));
          } catch {
            // في مكوّن خادم للقراءة فقط: الـ proxy يحدّث الكوكيز
          }
        },
      },
    },
  );
}

/**
 * عميل الخدمة: يتجاوز RLS، للخادم فقط.
 * يُستخدم لعمليات محددة: إيجاد الإيميل من رقم الجوال، تسجيل المحاولات، دخول العرض.
 */
export function supabaseAdmin() {
  const env = requirePublicEnv();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY is missing. Run `pnpm env:local`.');
  return createClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
