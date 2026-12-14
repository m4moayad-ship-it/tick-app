#!/usr/bin/env node
/**
 * مفاتيح VAPID لإشعارات الجوال.
 *   node scripts/gen-vapid.mjs --env-local   يكتبها في apps/web/.env.local (للتطوير)
 *   node scripts/gen-vapid.mjs               يطبعها لتضعها في Cloudflare:
 *       NEXT_PUBLIC_VAPID_PUBLIC_KEY (متغير بناء) و VAPID_PRIVATE_KEY (Secret) و VAPID_SUBJECT (رابط الموقع)
 * المفتاح الخاص سر: لا يُلصق في الكود ولا في محادثة.
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const b64url = (b) => Buffer.from(b).toString('base64url');
const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
  'sign',
  'verify',
]);
const publicKey = b64url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)));
const privateKey = (await crypto.subtle.exportKey('jwk', pair.privateKey)).d;

if (process.argv.includes('--env-local')) {
  const file = join(dirname(fileURLToPath(import.meta.url)), '..', 'apps', 'web', '.env.local');
  const current = existsSync(file) ? readFileSync(file, 'utf8') : '';
  if (/^VAPID_PRIVATE_KEY=/m.test(current)) {
    console.log('apps/web/.env.local فيه مفاتيح VAPID من قبل؛ لم يتغير شيء.');
  } else {
    appendFileSync(
      file,
      `\n# إشعارات الجوال (scripts/gen-vapid.mjs)\nNEXT_PUBLIC_VAPID_PUBLIC_KEY=${publicKey}\n# للخادم فقط\nVAPID_PRIVATE_KEY=${privateKey}\nVAPID_SUBJECT=http://localhost:3000\n`,
    );
    console.log(`كُتبت المفاتيح في ${file}`);
  }
} else {
  console.log(`NEXT_PUBLIC_VAPID_PUBLIC_KEY=${publicKey}`);
  console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
}
