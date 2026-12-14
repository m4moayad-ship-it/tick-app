import { isCronRequest } from '@/lib/cron-auth';
import { jobBeat } from '@/lib/job-beat';
import { dispatchPushes } from '@/lib/push/dispatch';

export const dynamic = 'force-dynamic';

/**
 * يرسل الإشعارات المنتظرة. لا يكشف بيانات ولا يقبل مدخلات: يفرّغ الصندوق الصادر فقط،
 * فيستدعيه مؤقت Cloudflare كل دقيقة والتطبيق بعد إرسال رسالة. نبضة صحة النظام لطلب المؤقت وحده،
 * فلا يُظهر طلب عام المؤقت سليماً وهو متوقف.
 */
export async function POST(req: Request) {
  const cron = await isCronRequest(req);
  try {
    const result = await dispatchPushes();
    if (cron) await jobBeat('push-dispatch', true);
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    if (cron) await jobBeat('push-dispatch', false, e instanceof Error ? e.message : 'failed');
    return Response.json(
      { error: 'failed' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
