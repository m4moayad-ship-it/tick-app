import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * كل تشغيل e2e يبدأ من بيانات نظيفة وحتمية: تُحذف حسابات الاختبار وشركاتها
 * ويُعاد بناء شركات العرض، فلا تتراكم البيانات بين التشغيلات ولا تختلف اللقطات.
 * على القاعدة المحلية فقط (Docker). للتخطي: E2E_NO_RESET=1
 */
const HERE = dirname(fileURLToPath(import.meta.url));
const MAILPIT = 'http://127.0.0.1:54324';

export default async function globalSetup() {
  if (process.env.E2E_NO_RESET === '1') return;
  const base = process.env.E2E_BASE_URL ?? 'http://localhost:3000';
  if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(base)) return;
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      '-e',
      'PGOPTIONS=-c client_min_messages=warning',
      'supabase_db_tick',
      'psql',
      '-U',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
      '-q',
    ],
    { input: readFileSync(join(HERE, 'reset.sql'), 'utf8'), stdio: ['pipe', 'ignore', 'inherit'] },
  );
  // صندوق الإيميل المحلي فارغ أيضاً، فلا يلتقط اختبار رمزاً قديماً
  await fetch(`${MAILPIT}/api/v1/messages`, { method: 'DELETE' }).catch(() => undefined);
}
