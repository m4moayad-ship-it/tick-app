/**
 * مفتاح المؤقت: مسارات المهام الداخلية لا يستدعيها إلا مؤقت Cloudflare نفسه (cloudflare/worker.js).
 * المؤقت يرسل بصمة SHA-256 لمفتاح الخادم في ترويسة x-tick-cron، فلا يُرسل المفتاح نفسه ولا يحتاج سراً جديداً،
 * ومن لا يملك المفتاح لا يستطيع حسابها.
 */
export const CRON_HEADER = 'x-tick-cron';

export async function cronToken(serverKey: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`tick-cron:${serverKey}`),
  );
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** مقارنة بزمن ثابت، فلا يكشف زمن الرد كم حرفاً صحيحاً */
function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function isCronRequest(
  req: Request,
  serverKey = process.env.SUPABASE_SERVICE_ROLE_KEY,
): Promise<boolean> {
  const got = req.headers.get(CRON_HEADER);
  if (!serverKey || !got) return false;
  return same(got, await cronToken(serverKey));
}
