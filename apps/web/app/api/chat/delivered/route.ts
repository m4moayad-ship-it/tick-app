import { supabaseServer } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** عامل الخدمة يبلّغ أن الإشعار وصل الجهاز، فتظهر علامة "وصلت" للمرسل (بجلسة المستخدم وRLS) */
export async function POST() {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getUser();
  if (!data.user)
    return Response.json({ ok: false }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  const { error } = await supabase.rpc('chat_mark_delivered');
  return Response.json(
    { ok: !error },
    { status: error ? 500 : 200, headers: { 'Cache-Control': 'no-store' } },
  );
}
