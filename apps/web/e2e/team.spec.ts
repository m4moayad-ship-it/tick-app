import { expect, test, type Browser, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * المرحلة 16 على شركة العرض في Supabase المحلي، مع لقطات الشاشات:
 * المالك يرقّي موظفاً ← الموظف يرى دوره الجديد بلغته ← إيقاف بسبب وإعادة ← طرد وإظهار المطرودين ←
 * نافذة نقل الملكية ← آخر مالك محمي ← المصفوفة مجمّعة ← سجل التدقيق؛ ثم المشرف محصور بصلاحياته في موقعه.
 * يعيد العضويات كما كانت في النهاية.
 * التشغيل: pnpm --filter @tick/web exec playwright test e2e/team.spec.ts --no-deps
 */
const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, '..', '..', '..', 'docs', 'design', 'screens', 'phase-16');
const msgs = (l: string) =>
  JSON.parse(
    readFileSync(join(HERE, '..', '..', '..', 'packages', 'i18n', 'messages', `${l}.json`), 'utf8'),
  );
const ar = msgs('ar');
const ur = msgs('ur');
const en = msgs('en');
const DEMO = '11111111-0000-4000-8000-000000000001';

function sql(query: string): string {
  return execFileSync('docker', [
    'exec',
    'supabase_db_tick',
    'psql',
    '-U',
    'postgres',
    '-tAc',
    query,
  ])
    .toString()
    .trim();
}

/** عضوية شخص في المطبخ المركزي بشركة العرض: المعرّف والدور (للإعادة في النهاية). */
function membership(nameAr: string) {
  const [id, role] = sql(
    `select m.id || '|' || m.role_id from public.memberships m join public.profiles p on p.id = m.user_id
     join public.sites s on s.id = m.site_id
     where m.company_id = '${DEMO}' and p.full_name ->> 'ar' = '${nameAr}' and s.name ->> 'ar' like 'المطبخ%'`,
  ).split('|');
  return { id: id!, role: role! };
}

async function shoot(page: Page, name: string) {
  await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
  await page.waitForTimeout(400);
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: join(OUT, `${name}.jpg`), type: 'jpeg', quality: 72 });
}

async function enterAs(
  browser: Browser,
  person: string,
  { locale = 'ar', width = 1440, dark = false } = {},
) {
  const ctx = await browser.newContext({
    viewport: { width, height: 900 },
    locale: locale === 'ar' ? 'ar-SA' : locale,
    timezoneId: 'Asia/Riyadh',
    reducedMotion: 'reduce',
    colorScheme: dark ? 'dark' : 'light',
  });
  const page = await ctx.newPage();
  await page.goto(`/${locale}/demo`);
  await page.waitForFunction(() => '__tick' in window);
  await page.locator(`[data-person="${person}"] button`).first().click();
  await page.waitForURL(/\/(m|console)\//);
  return page;
}

async function openPeople(page: Page, locale = 'ar') {
  await page.goto(`/${locale}/console/people`);
  await expect(page.getByRole('row', { name: /رحيم الدين|Rahim Uddin/ })).toBeVisible();
}

async function openMember(page: Page, name: RegExp) {
  await page.getByRole('row', { name }).first().click();
  await expect(
    page.getByText(ar.console.people.team.manage).or(page.getByText(en.console.people.team.manage)),
  ).toBeVisible();
}

const modal = (page: Page) => page.locator('dialog[open]').last();

test('team management: promote, suspend, remove, transfer, last owner, scope and audit', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const t = ar.console.people.team;
  const rafiq = membership('محمد رفيق');
  const rahim = membership('رحيم الدين');
  const clearNotes = () =>
    sql(`delete from public.notifications where company_id = '${DEMO}' and kind = 'role_changed'`);
  clearNotes();
  try {
    // ── المالك: القائمة بالحالة، وترقية موظف لمشرف ─────────────────────────────
    const owner = await enterAs(browser, 'p-owner');
    await openPeople(owner);
    await shoot(owner, 'ar-light-people-status');
    await openMember(owner, /محمد رفيق/);
    await owner.getByLabel(ar.console.people.changeRole).selectOption({ label: 'المشرف' });
    await expect(owner.getByText(t.done.role)).toBeVisible();
    await shoot(owner, 'ar-light-member-promoted');

    // ── الموظف يرى دوره الجديد بلغته (الأردية) ─────────────────────────────────
    const worker = await enterAs(browser, 'p-rafiq', { locale: 'ur', width: 390 });
    await worker
      .getByRole('button', { name: /Notifications|اطلاعات/ })
      .first()
      .click();
    await expect(
      modal(worker).getByText(ur.notify.roleChanged.replace('{role}', 'المشرف').split(':')[0]),
    ).toBeVisible();
    await shoot(worker, 'ur-light-role-changed');
    await worker.context().close();

    // ── إيقاف بسبب، ثم إعادة ────────────────────────────────────────────────────
    await owner.getByRole('button', { name: t.suspend, exact: true }).click();
    await modal(owner).getByLabel(t.reason).fill('غياب ثلاثة أيام بلا إشعار');
    await shoot(owner, 'ar-light-suspend-dialog');
    await modal(owner).getByRole('button', { name: t.suspend, exact: true }).click();
    await expect(owner.getByText(t.done.suspend)).toBeVisible();
    await expect(owner.getByRole('heading', { name: new RegExp(t.state.suspended) })).toBeVisible();
    await shoot(owner, 'ar-light-member-suspended');
    await owner.getByRole('button', { name: t.reactivate }).click();
    await expect(owner.getByText(t.done.reactivate)).toBeVisible();

    // ── طرد، والمطرود يظهر عند الطلب ────────────────────────────────────────────
    await owner.getByRole('button', { name: t.remove }).click();
    await modal(owner).getByRole('button', { name: t.remove }).click();
    await expect(owner.getByText(t.done.remove)).toBeVisible();
    await owner.keyboard.press('Escape');
    await expect(owner.getByRole('row', { name: /محمد رفيق/ })).toHaveCount(0);
    await owner.getByLabel(new RegExp(t.showRemoved)).check();
    await expect(owner.getByRole('row', { name: /محمد رفيق/ })).toContainText(t.state.removed);
    await shoot(owner, 'ar-light-people-removed');

    // ── نقل الملكية (النافذة فقط؛ التنفيذ مغطى في اختبار القاعدة) ─────────────────
    await openMember(owner, /سارة القحطاني/);
    await owner.getByRole('button', { name: t.transfer }).click();
    await expect(modal(owner).getByLabel(t.myNewRole)).toBeVisible();
    await shoot(owner, 'ar-light-transfer-dialog');
    await owner.keyboard.press('Escape');
    await owner.keyboard.press('Escape');

    // ── آخر مالك محمي ───────────────────────────────────────────────────────────
    await openMember(owner, /عبدالله الحربي/);
    await expect(owner.getByText(t.lastOwner)).toBeVisible();
    await expect(owner.getByRole('button', { name: t.suspend, exact: true })).toHaveCount(0);
    await shoot(owner, 'ar-light-last-owner');
    await owner.keyboard.press('Escape');

    // ── المصفوفة مجمّعة بالمجال، وسجل التدقيق ────────────────────────────────────
    await owner.getByRole('tab', { name: ar.console.people.tabs.matrix }).click();
    await expect(
      owner.getByRole('table').getByText(t.groups.people, { exact: true }),
    ).toBeVisible();
    await shoot(owner, 'ar-light-matrix');
    await owner.goto('/ar/console/audit');
    await expect(owner.getByText('إيقاف عضو').first()).toBeVisible();
    await shoot(owner, 'ar-light-audit-team');
    await owner.context().close();

    // ── المشرف: مدير فرع في مخيم منى، لكنه مشرف في المطبخ — لا يمس مدير الفرع هنا ──
    const sup = await enterAs(browser, 'p-super');
    await openPeople(sup);
    await openMember(sup, /سارة القحطاني/);
    await expect(sup.getByText(t.denied.above_you)).toBeVisible();
    await shoot(sup, 'ar-light-supervisor-above-you');
    await sup.keyboard.press('Escape');
    await openMember(sup, /رحيم الدين/);
    await expect(sup.getByRole('button', { name: t.suspend, exact: true })).toBeVisible();
    await expect(sup.getByRole('button', { name: t.remove })).toHaveCount(0);
    await shoot(sup, 'ar-light-supervisor-scope');
    await sup.context().close();

    // ── الإنجليزية الداكنة: لوحة العضو ───────────────────────────────────────────
    const dark = await enterAs(browser, 'p-owner', { locale: 'en', dark: true });
    await openPeople(dark, 'en');
    await openMember(dark, /Rahim Uddin/);
    await expect(
      dark.getByRole('button', { name: en.console.people.team.suspend, exact: true }),
    ).toBeVisible();
    await shoot(dark, 'en-dark-member-panel');
    await dark.context().close();
  } finally {
    clearNotes();
    // العرض يعود كما كان: الدور والحالة
    for (const m of [rafiq, rahim]) {
      sql(
        `update public.memberships set role_id = '${m.role}', active = true, suspended_at = null, removed_at = null where id = '${m.id}'`,
      );
    }
  }
});
