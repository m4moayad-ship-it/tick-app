import { isCronRequest } from '@/lib/cron-auth';
import { jobBeat } from '@/lib/job-beat';
import { purgeExpiredFiles } from '@/lib/retention';

export const dynamic = 'force-dynamic';

/**
 * يحذف الملفات المنتهية مدة احتفاظها. لا يقبل مدخلات ولا يكشف بيانات: يحذف فقط ما تجاوز
 * مدة شركته، فيستدعيه مؤقت Cloudflare كل ساعة (cloudflare/worker.js). ويسجّل نبضة لصحة النظام.
 */
export async function POST(req: Request) {
  // لا يستدعيه إلا المؤقت: طلب عام كان يشغّل الحذف متى شاء ويسجّل نبضة "تعمل" كاذبة
  if (!(await isCronRequest(req)))
    return Response.json(
      { error: 'not_found' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } },
    );
  try {
    const result = await purgeExpiredFiles();
    await jobBeat('storage-retention', result.failed === 0, `${result.failed} files failed`);
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    await jobBeat('storage-retention', false, e instanceof Error ? e.message : 'failed');
    return Response.json(
      { error: 'failed' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
