#!/usr/bin/env node
/**
 * يقرأ عنوان Supabase المحلي ومفتاحه العام من `supabase status`
 * ويكتبهما في apps/web/.env.local. لا يكتب مفتاح service_role.
 */
import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

let output;
try {
  // أمر ثابت بدون مدخلات من المستخدم
  output = execSync('pnpm exec supabase status -o env', {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
} catch {
  console.error('Supabase لا يعمل. شغّله أولاً: pnpm db:start');
  process.exit(1);
}

const values = Object.fromEntries(
  output
    .split(/\r?\n/)
    .map((line) => /^([A-Z_]+)="?(.*?)"?$/.exec(line.trim()))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]),
);

const url = values.API_URL;
const anon = values.ANON_KEY || values.PUBLISHABLE_KEY;
const service = values.SERVICE_ROLE_KEY;
if (!url || !anon || !service) {
  console.error('لم أجد API_URL أو المفتاح العام في مخرجات supabase status.');
  process.exit(1);
}

const target = join(root, 'apps', 'web', '.env.local');
writeFileSync(
  target,
  `# مولّد بواسطة pnpm env:local — ${new Date().toISOString()}\n` +
    `NEXT_PUBLIC_SUPABASE_URL=${url}\nNEXT_PUBLIC_SUPABASE_ANON_KEY=${anon}\n` +
    `# للخادم فقط — لا يبدأ بـ NEXT_PUBLIC_ فلا يصل للمتصفح أبداً\nSUPABASE_SERVICE_ROLE_KEY=${service}\n`,
);
console.log(`كُتب ${target}`);
