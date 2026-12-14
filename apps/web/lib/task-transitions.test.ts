import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TASK_TRANSITIONS } from '@tick/domain';
import { describe, expect, it } from 'vitest';

/** جدول task_transitions في القاعدة يجب أن يطابق آلة الحالات في packages/domain حرفياً (ARCHITECTURE §6). */
describe('task transitions in the database', () => {
  it('match the domain model exactly', () => {
    const migrations = join(
      dirname(fileURLToPath(import.meta.url)),
      '../../../supabase/migrations',
    );
    const file = readdirSync(migrations).find((f: string) => f.endsWith('_templates_tasks.sql'))!;
    const sql = readFileSync(join(migrations, file), 'utf8');
    const block = sql.slice(
      sql.indexOf('insert into public.task_transitions'),
      sql.indexOf(';', sql.indexOf('insert into public.task_transitions')),
    );
    const rows = [...block.matchAll(/\('(\w+)', '(\w+)', '\{([^}]*)\}', (true|false)\)/g)].map(
      (m) => ({
        from: m[1],
        to: m[2],
        by: m[3]!.split(','),
        requiresReason: m[4] === 'true',
      }),
    );
    const expected = TASK_TRANSITIONS.map((t) => ({
      from: t.from,
      to: t.to,
      by: [...t.by],
      requiresReason: Boolean(t.requiresReason),
    }));
    expect(rows).toEqual(expected);
  });
});
