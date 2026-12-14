import 'server-only';
import { supabaseAdmin } from '@/lib/supabase/server';

/**
 * حذف الملفات الأقدم من مدة احتفاظ شركتها: السيلفي 90 يوماً والصوت 30 افتراضياً.
 * القاعدة تختار المستحق (public.retention_due)، والحذف عبر Storage API بمفتاح الخدمة (الحذف المباشر
 * من جدول التخزين لا يحرر المساحة)، ثم تُمسح الإشارات ويُسجّل العدد (public.retention_mark_purged).
 */
export async function purgeExpiredFiles(limit = 500): Promise<{ deleted: number; failed: number }> {
  const db = supabaseAdmin();
  const { data, error } = await db.rpc('retention_due', { p_limit: limit });
  if (error) throw new Error(error.message);
  const byBucket = new Map<string, string[]>();
  for (const f of data ?? []) byBucket.set(f.bucket, [...(byBucket.get(f.bucket) ?? []), f.name]);

  let deleted = 0;
  let failed = 0;
  for (const [bucket, names] of byBucket) {
    for (let i = 0; i < names.length; i += 100) {
      const chunk = names.slice(i, i + 100);
      const { data: removed, error: e } = await db.storage.from(bucket).remove(chunk);
      if (e) {
        failed += chunk.length;
        continue;
      }
      const gone = (removed ?? []).map((o) => o.name);
      if (gone.length > 0) {
        await db.rpc('retention_mark_purged', { p_bucket: bucket, p_names: gone });
        deleted += gone.length;
      }
      failed += chunk.length - gone.length;
    }
  }
  return { deleted, failed };
}
