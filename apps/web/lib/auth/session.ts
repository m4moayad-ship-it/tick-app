import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@tick/db-types';
import { headers } from 'next/headers';
import { decodeClaims } from '@/lib/supabase/claims';
import { deviceLabel, type SessionInfo } from './rules';

/**
 * بعد أي دخول ناجح (كلمة سر، رمز، Google، العرض): يسجّل الجهاز والتدقيق مرة لكل جلسة،
 * ويقرأ الدور من الرمز ويعرف إن كان الشخص لم يوافق على الخصوصية بعد، أو لم يكمل ملفه (حساب جديد).
 */
export async function finishSignIn(
  supabase: SupabaseClient<Database>,
  locale = 'ar',
): Promise<SessionInfo | null> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) return null;
  // من سجّل بنفسه ليس له ملف بعد: يُنشأ هنا ويُسأل أسئلته قبل أي شيء
  const { data: onboarded } = await supabase.rpc('ensure_my_profile', { p_locale: locale });
  const ua = (await headers()).get('user-agent') ?? '';
  await supabase.rpc('record_sign_in', { p_label: deviceLabel(ua) });
  const claims = decodeClaims(data.session.access_token);
  const { count } = await supabase.from('consents').select('id', { count: 'exact', head: true });
  return {
    role: claims?.app_role ?? null,
    demoPerson: claims?.app_metadata?.demo_person ?? null,
    needsConsent: (count ?? 0) === 0,
    needsProfile: onboarded === false,
  };
}
