#!/usr/bin/env node
/** يولّد أنواع TypeScript من قاعدة البيانات المحلية إلى packages/db-types (UTF-8 بدون BOM). */
import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = execSync('pnpm exec supabase gen types typescript --local', {
  cwd: root,
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'ignore'],
  maxBuffer: 20 * 1024 * 1024,
});
const target = join(root, 'packages', 'db-types', 'src', 'database.ts');
writeFileSync(target, `// مولّد بواسطة pnpm db:types — لا تعدّله يدوياً.\n${out}`);
console.log(`wrote ${target}`);
