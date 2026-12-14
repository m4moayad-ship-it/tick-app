#!/usr/bin/env node
/**
 * يفحص ما يصل للمتصفح بعد البناء:
 * لا مفتاح service_role، ولا قيمة أي سر خادم (من متغيرات البيئة إن وُجدت)، ولا أي JWT دوره service_role.
 * يمر على .next/static و public (ومنها sw.js).
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = join(dirname(fileURLToPath(import.meta.url)), '..', 'apps', 'web');
const roots = [join(web, '.next', 'static'), join(web, 'public')].filter(existsSync);
if (!existsSync(join(web, '.next', 'static'))) {
  console.error('لم أجد .next/static — ابنِ أولاً (pnpm --filter @tick/web build).');
  process.exit(1);
}

const SECRET_ENV = [
  'SUPABASE_SERVICE_ROLE_KEY',
  'VAPID_PRIVATE_KEY',
  'SUPABASE_DB_PASSWORD',
  'DATABASE_URL',
];
const secrets = SECRET_ENV.map((k) => [k, process.env[k]]).filter(([, v]) => v && v.length >= 16);

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (/\.(js|mjs|cjs|json|html|txt|map)$/.test(name)) yield p;
  }
}

const JWT = /eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g;
const problems = [];
let scanned = 0;
for (const root of roots) {
  for (const f of files(root)) {
    scanned++;
    const text = readFileSync(f, 'utf8');
    const where = relative(web, f);
    for (const [k, v] of secrets) if (text.includes(v)) problems.push(`${where}: قيمة ${k}`);
    for (const m of text.match(JWT) ?? []) {
      try {
        const payload = JSON.parse(Buffer.from(m.split('.')[1], 'base64url').toString('utf8'));
        if (payload.role === 'service_role') problems.push(`${where}: JWT بدور service_role`);
      } catch {
        // ليس JWT صالحاً
      }
    }
  }
}

if (problems.length) {
  console.error(`✗ أسرار خادم في ملفات المتصفح:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`✓ فحصت ${scanned} ملفاً للمتصفح: لا مفتاح service_role ولا أسرار خادم.`);
