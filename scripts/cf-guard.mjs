#!/usr/bin/env node
/**
 * يمنع نشر سرّ خادم من ملفات .env داخل حزمة Cloudflare.
 * OpenNext ينسخ قيم ملفات .env إلى next-env.mjs داخل الـ Worker؛ على خوادم Cloudflare لا توجد ملفات .env
 * فتبقى فارغة، والأسرار تأتي من لوحة Cloudflare. لو بُني من جهاز فيه apps/web/.env.local، نوقف البناء.
 */
import { existsSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const web = join(dirname(fileURLToPath(import.meta.url)), '..', 'apps', 'web');
const file = join(web, '.open-next', 'cloudflare', 'next-env.mjs');
if (!existsSync(file)) {
  console.error('لم أجد .open-next/cloudflare/next-env.mjs — هل اكتمل بناء OpenNext؟');
  process.exit(1);
}

const env = await import(pathToFileURL(file).href);
const leaked = Object.keys(env.production ?? {}).filter((k) => !k.startsWith('NEXT_PUBLIC_'));
if (leaked.length > 0) {
  rmSync(join(web, '.open-next'), { recursive: true, force: true });
  console.error(
    `✗ أوقفت البناء: ${leaked.join(', ')} من ملف .env دخل حزمة الـ Worker.\n` +
      '  ابنِ بدون apps/web/.env.local (خوادم Cloudflare تبني بدونه)، وضع الأسرار في لوحة Cloudflare كـ Secret.',
  );
  process.exit(1);
}
console.log('✓ لا أسرار خادم من ملفات .env داخل الحزمة.');
