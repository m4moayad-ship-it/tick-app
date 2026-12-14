// نقطة دخول الـ Worker: نفس تطبيق OpenNext، مع مؤقت كل دقيقة يرسل إشعارات الجوال المنتظرة،
// ومرة كل ساعة (الدقيقة 7) يحذف الملفات المنتهية مدة احتفاظها.
// ملف JavaScript عادي يحزمه wrangler، خارج فحص TypeScript لأن .open-next يُولَّد عند البناء فقط.
import handler from '../.open-next/worker.js';
import { CRON_HEADER, cronToken } from '../lib/cron-auth';

// مسار الحذف لا يقبل إلا طلب المؤقت: بصمة مفتاح الخادم في ترويسة، لا المفتاح نفسه
const internal = async (path, env) =>
  new Request(`https://tick.internal${path}`, {
    method: 'POST',
    headers: env.SUPABASE_SERVICE_ROLE_KEY
      ? { [CRON_HEADER]: await cronToken(env.SUPABASE_SERVICE_ROLE_KEY) }
      : {},
  });

export default {
  fetch: handler.fetch,
  async scheduled(event, env, ctx) {
    ctx.waitUntil(handler.fetch(await internal('/api/push/dispatch', env), env, ctx));
    if (new Date(event.scheduledTime).getUTCMinutes() === 7) {
      ctx.waitUntil(handler.fetch(await internal('/api/storage/retention', env), env, ctx));
    }
  },
};
