'use client';

import { createBrowserClient } from '@supabase/ssr';
import type { Database } from '@tick/db-types';

let client: ReturnType<typeof createBrowserClient<Database>> | null = null;

/** عميل المتصفح: المفتاح العام فقط، وكل البيانات محمية بـ RLS. */
export function supabaseBrowser() {
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error('Supabase is not configured. Run `pnpm env:local`.');
  client = createBrowserClient<Database>(url, key);
  return client;
}
