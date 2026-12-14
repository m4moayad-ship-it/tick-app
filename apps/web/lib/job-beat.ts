import 'server-only';
import { supabaseAdmin } from '@/lib/supabase/server';

/** نبضة مهمة تعمل خارج القاعدة لصفحة "صحة النظام". لا تُفشل المهمة نفسها أبداً. */
export async function jobBeat(
  job: 'storage-retention' | 'push-dispatch',
  ok: boolean,
  error?: string,
) {
  try {
    await supabaseAdmin().rpc('health_beat', {
      p_job: job,
      p_ok: ok,
      p_error: ok ? undefined : (error ?? 'failed').slice(0, 200),
    });
  } catch {
    // صحة النظام تعرضها "متأخرة" إن لم تصل النبضة، وهذا يكفي
  }
}
