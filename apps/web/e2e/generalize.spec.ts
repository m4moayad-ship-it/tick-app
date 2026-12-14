import { expect, test, type Browser, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * المرحلة 17 على شركة العرض الثالثة في Supabase المحلي، مع لقطات الشاشات:
 * الصفحة الرئيسية بقطاعات عامة ← شركات العرض الثلاث ← المديرة ترى سلسلة اليوم بلا وحدات المخزون والمعدات ←
 * الوحدة المطفأة لا تفتح حتى بالرابط ← صفحة السلاسل ← الموظف يرى السلسلة بلغته (الأردية) ←
 * المالك يثبّت حزمة البرمجة فتُضاف سلسلتها ← إطفاء المناوبات من صفحة الشركة يخفيها من الجدولة.
 * التشغيل: pnpm --filter @tick/web exec playwright test e2e/generalize.spec.ts
 */
const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, '..', '..', '..', 'docs', 'design', 'screens', 'phase-17');
const msgs = (l: string) =>
  JSON.parse(
    readFileSync(join(HERE, '..', '..', '..', 'packages', 'i18n', 'messages', `${l}.json`), 'utf8'),
  );
const ar = msgs('ar');
const ur = msgs('ur');
const GENERAL = '11111111-0000-4000-8000-000000000003';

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

async function shoot(page: Page, name: string, fullPage = false) {
  await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
  await page.waitForTimeout(400);
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: join(OUT, `${name}.jpg`), type: 'jpeg', quality: 72, fullPage });
}

async function enterAs(
  browser: Browser,
  person: string,
  { locale = 'ar', width = 1440, console = false } = {},
) {
  const ctx = await browser.newContext({
    viewport: { width, height: 900 },
    locale: locale === 'ar' ? 'ar-SA' : locale,
    timezoneId: 'Asia/Riyadh',
    reducedMotion: 'reduce',
  });
  const page = await ctx.newPage();
  await page.goto(`/${locale}/demo`);
  await page.waitForFunction(() => '__tick' in window);
  await page.getByRole('radio', { name: /رِفاد|Rifad/ }).click();
  const card = page.locator(`[data-person="${person}"]`);
  await card
    .getByRole('button')
    .nth(console ? 1 : 0)
    .click();
  await page.waitForURL(/\/(m|console)\//);
  return page;
}

// لا انتظار بلا نهاية لنقرة أو تنقّل
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000 });

const stage = (page: Page, nameAr: RegExp) =>
  page.locator('ol > li').filter({ hasText: nameAr }).first();

test('generalize: neutral landing, general demo company, modules, chains and packs', async ({
  browser,
}) => {
  test.setTimeout(360_000);
  const chain = ar.chain;

  // ── الصفحة الرئيسية: قطاعات عامة لا مطبخاً فقط ──────────────────────────────
  const visitor = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await visitor.goto('/ar');
  await expect(visitor.getByText(ar.landing.sectors.logistics.title)).toBeVisible();
  await expect(visitor.getByText(ar.landing.sectors.software.title)).toBeVisible();
  await visitor.getByText(ar.landing.sectors.offices.title).scrollIntoViewIfNeeded();
  await shoot(visitor, 'ar-light-landing-sectors');

  // ── شاشة العرض: ثلاث شركات ─────────────────────────────────────────────────
  await visitor.goto('/ar/demo');
  await visitor.waitForFunction(() => '__tick' in window);
  await expect(visitor.getByRole('radio')).toHaveCount(3);
  await visitor.getByRole('radio', { name: /رِفاد/ }).click();
  await expect(visitor.locator('[data-person="g-irfan"]')).toBeVisible();
  await shoot(visitor, 'ar-light-demo-three-companies');
  await visitor.context().close();

  // ── المديرة: سلسلة اليوم في اللوحة، ولا مخزون ولا معدات في القائمة ─────────────
  const manager = await enterAs(browser, 'g-manager', { console: true });
  await manager.goto('/ar/console/overview');
  await expect(
    manager.getByText(chain.reached.replace('{stage}', 'فرز الطرود حسب المسار')),
  ).toBeVisible();
  await expect(stage(manager, /استلام الشحنات/)).toContainText(chain.state.done);
  await expect(stage(manager, /فرز الطرود/)).toContainText(chain.state.active);
  await expect(stage(manager, /تحميل مركبات/)).toContainText(chain.state.waiting);
  await expect(stage(manager, /تحميل مركبات/)).toContainText(chain.reason.waiting_previous);
  const nav = manager.getByRole('navigation').first();
  await expect(nav.locator('a[href$="/console/chains"]')).toBeVisible();
  await expect(nav.locator('a[href$="/console/inventory"]')).toHaveCount(0);
  await expect(nav.locator('a[href$="/console/assets"]')).toHaveCount(0);
  await shoot(manager, 'ar-light-overview-chain');

  // الوحدة المطفأة لا تفتح حتى بالرابط المباشر
  await manager.goto('/ar/console/inventory');
  await expect(manager.getByText(ar.common.moduleOffTitle)).toBeVisible();
  await shoot(manager, 'ar-light-module-off');

  // صفحة السلاسل: اليوم + تعديل
  await manager.goto('/ar/console/chains');
  await expect(manager.getByRole('heading', { name: 'من الاستلام إلى التوصيل' })).toBeVisible();
  await manager.getByRole('button', { name: ar.console.chains.edit }).first().click();
  await expect(manager.getByLabel(ar.console.chains.name)).toHaveValue('من الاستلام إلى التوصيل');
  await shoot(manager, 'ar-light-chains-edit', true);
  await manager.getByRole('button', { name: ar.console.chains.cancel }).click();

  // ── الموظف بالأردية على الجوال: السلسلة نفسها بلغته، ولا تبويب مخزون ─────────
  const worker = await enterAs(browser, 'g-irfan', { locale: 'ur', width: 390 });
  await worker.goto('/ur/m/tasks');
  await expect(worker.getByText(ur.chain.state.active).first()).toBeVisible();
  await expect(worker.locator('a[href$="/m/inventory"]')).toHaveCount(0);
  await shoot(worker, 'ur-light-tasks-chain');
  await worker.context().close();

  // ── المالك يثبّت حزمة البرمجة فتُضاف سلسلتها اليومية ─────────────────────────
  const owner = await enterAs(browser, 'g-owner', { console: true });
  await owner.goto('/ar/console/packs');
  const software = owner
    .locator('li, article, div')
    .filter({ has: owner.getByText(ar.console.packs.items.software.name, { exact: true }) })
    .filter({ has: owner.getByRole('button', { name: ar.console.packs.install }) })
    .last();
  await software.getByRole('button', { name: ar.console.packs.install }).click();
  await expect(
    owner.getByText(ar.console.packs.chainAdded.replace('{name}', 'تنفيذ ← مراجعة ← نشر')),
  ).toBeVisible();
  await shoot(owner, 'ar-light-pack-installed');
  await owner.goto('/ar/console/chains');
  await expect(owner.getByRole('heading', { name: 'تنفيذ ← مراجعة ← نشر' })).toBeVisible();
  await expect(owner.getByText(chain.state.none).first()).toBeVisible();

  // ── إطفاء المناوبات من صفحة الشركة يخفيها من الجدولة، ثم إعادتها ──────────────
  try {
    await owner.goto('/ar/console/company');
    const shifts = owner.getByRole('switch', { name: ar.console.company.moduleNames.shifts });
    await expect(shifts).toBeChecked();
    // المفتاح مربع مخفي بصرياً داخل تسمية: يُضغط كما يضغطه المستخدم
    await owner.locator('label').filter({ has: shifts }).click();
    await expect(shifts).not.toBeChecked();
    await owner
      .getByRole('switch', { name: ar.console.company.moduleNames.inventory })
      .scrollIntoViewIfNeeded();
    await shoot(owner, 'ar-light-company-modules');
    expect(
      sql(
        `select modules ->> 'shifts' from public.company_settings where company_id = '${GENERAL}'`,
      ),
    ).toBe('false');
    await owner.goto('/ar/console/schedules');
    await expect(owner.getByRole('tab', { name: ar.console.schedules.tabs.shifts })).toHaveCount(0);
  } finally {
    sql(
      `update public.company_settings set modules = modules || '{"shifts": true}' where company_id = '${GENERAL}'`,
    );
  }
  await owner.context().close();
  await manager.context().close();
});
