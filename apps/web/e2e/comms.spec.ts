import { expect, test, type Browser, type Page } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * المرحلة 19 على شركة العرض في Supabase المحلي، مع لقطات الشاشات:
 * الموظف: شريط الإعلانات ← "قرأت" ← تعليقات المهمة وسبب تأخير بضغطة ← رسالة صوتية ← بطاقة أدائي.
 * المدير في اللوحة: الإعلانات ومن قرأ ومن لم يقرأ ← نشر إعلان ← التقرير اليومي وتصديره.
 * التشغيل: pnpm --filter @tick/web exec playwright test e2e/comms.spec.ts
 */
const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, '..', '..', '..', 'docs', 'design', 'screens', 'phase-19');
const msgs = (l: string) =>
  JSON.parse(
    readFileSync(join(HERE, '..', '..', '..', 'packages', 'i18n', 'messages', `${l}.json`), 'utf8'),
  );
const ar = msgs('ar');
const en = msgs('en');

async function shoot(page: Page, name: string, fullPage = false) {
  await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
  await page.waitForTimeout(400);
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: join(OUT, `${name}.jpg`), type: 'jpeg', quality: 72, fullPage });
}

async function enterAs(
  browser: Browser,
  person: string,
  {
    locale = 'ar',
    width = 1440,
    console = false,
    dark = false,
    mic = false,
  }: { locale?: string; width?: number; console?: boolean; dark?: boolean; mic?: boolean } = {},
) {
  const ctx = await browser.newContext({
    viewport: { width, height: 900 },
    locale: locale === 'ar' ? 'ar-SA' : locale,
    timezoneId: 'Asia/Riyadh',
    reducedMotion: 'reduce',
    colorScheme: dark ? 'dark' : 'light',
    permissions: mic ? ['microphone'] : [],
  });
  const page = await ctx.newPage();
  await page.goto(`/${locale}/demo`);
  await page.waitForFunction(() => '__tick' in window);
  await page.getByRole('radio', { name: /الضيافة|Diyafa/ }).click();
  const buttons = page.locator(`[data-person="${person}"]`).getByRole('button');
  await (console ? buttons.last() : buttons.first()).click();
  await page.waitForURL(/\/(m|console)\//);
  return page;
}

// ميكروفون وهمي من Chromium: يسجّل نغمة ثابتة بلا نافذة إذن
test.use({
  actionTimeout: 30_000,
  navigationTimeout: 120_000,
  launchOptions: {
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
  },
});

test('comms: announcements, task comments, delay reasons, voice note and my card', async ({
  browser,
}) => {
  test.setTimeout(420_000);
  const c = ar.comms;

  // ── الموظف: إعلان عاجل لم يقرأه في أعلى "مهامي" ─────────────────────────────
  const rafiq = await enterAs(browser, 'p-rafiq', { width: 390, mic: true });
  await rafiq.goto('/ar/m/tasks');
  const banner = rafiq.getByRole('link', { name: /اضغط لقراءتها/ });
  await expect(banner).toBeVisible();
  await shoot(rafiq, '01-worker-tasks-banner');
  await banner.click();
  await rafiq.waitForURL(/\/m\/announcements/);
  const urgent = rafiq
    .getByRole('article')
    .filter({ hasText: 'إلزامي: الكمامة والقفازات في منطقة التحضير' });
  await expect(urgent.getByText(c.ann.urgent)).toBeVisible();
  await expect(urgent.getByText(c.ann.unread)).toBeVisible();
  await shoot(rafiq, '02-worker-announcements');
  await urgent.getByRole('button', { name: c.ann.read }).click();
  await expect(urgent.getByText(/^قرأته /)).toBeVisible();
  await rafiq.goto('/ar/m/tasks');
  await expect(rafiq.getByText(c.me.open, { exact: true })).toBeVisible();

  // ── التعليقات وسبب التأخير بضغطة على مهمة متوقفة ──────────────────────────────
  await rafiq
    .getByRole('link', { name: /كبسة لحم — غداء مخيم منى 12/ })
    .filter({ hasNotText: /علّق/ })
    .first()
    .click();
  await rafiq.waitForURL(/\/m\/tasks\/[0-9a-f-]{36}$/);
  const thread = rafiq.locator('section[aria-labelledby="thread-title"]');
  await expect(thread.getByText('الرز ما وصل مخزن المطبخ.')).toBeVisible();
  await expect(thread.getByText('تم التحويل، الرز في الطريق خلال 20 دقيقة.')).toBeVisible();
  const box = thread.getByPlaceholder(c.comments.placeholder);
  await box.fill('@خال');
  await thread
    .getByRole('listbox', { name: c.comments.mentionsLabel })
    .getByRole('button')
    .first()
    .click();
  await box.pressSequentially(' وصل الرز، أبدأ الآن.');
  await thread.getByRole('button', { name: c.comments.send }).click();
  await expect(thread.getByText(/وصل الرز، أبدأ الآن\./).first()).toBeVisible();
  await thread
    .getByRole('group', { name: c.comments.delayTitle })
    .getByRole('button', { name: c.reasons.staff })
    .click();
  await expect(thread.getByRole('status')).toHaveText(c.comments.delaySent);
  await thread.scrollIntoViewIfNeeded();
  await shoot(rafiq, '03-worker-task-thread');

  // ── رسالة صوتية في محادثة الموقع ───────────────────────────────────────────────
  await rafiq.goto('/ar/m/chat');
  await rafiq.locator('a[href*="/m/chat/"]').first().click();
  await rafiq.waitForURL(/\/m\/chat\/[0-9a-f-]{36}/);
  await rafiq.getByRole('button', { name: c.voice.record }).click();
  await expect(rafiq.getByRole('status').filter({ hasText: /يسجّل/ })).toBeVisible();
  await rafiq.waitForTimeout(2500);
  await shoot(rafiq, '04-worker-voice-recording');
  await rafiq.getByRole('button', { name: c.voice.stop }).click();
  await expect(rafiq.locator('audio').last()).toBeVisible({ timeout: 30_000 });
  await shoot(rafiq, '05-worker-voice-sent');

  // ── بطاقة أدائي ────────────────────────────────────────────────────────────────
  await rafiq.goto('/ar/m/performance');
  await expect(rafiq.getByText(c.me.compliance, { exact: true })).toBeVisible();
  await expect(rafiq.getByText(c.me.completed, { exact: true })).toBeVisible();
  await shoot(rafiq, '06-worker-my-card');
  await rafiq.getByRole('button', { name: c.me.month }).click();
  await expect(rafiq.getByText(c.me.daysChart).first()).toBeVisible();
  await shoot(rafiq, '07-worker-my-card-30d', true);
  // ── روابط ثابتة من "حسابي" ولو قُرئت الإعلانات كلها ──────────────────────────
  await rafiq.goto('/ar/m/account');
  await expect(rafiq.getByRole('link', { name: new RegExp(c.me.open) })).toBeVisible();
  await rafiq.getByRole('link', { name: new RegExp(ar.nav.announcements) }).click();
  await rafiq.waitForURL(/\/m\/announcements/);
  await rafiq.context().close();

  // ── المشرف من الجوال: إدارة الإعلانات من "الفريق" ──────────────────────────────
  const khalid = await enterAs(browser, 'p-super', { width: 390 });
  await khalid.goto('/ar/m/team');
  const manage = khalid.getByRole('link', { name: new RegExp(ar.commsAdmin.ann.manage) });
  await expect(manage).toBeVisible();
  await shoot(khalid, '13-supervisor-team-links');
  await manage.click();
  await khalid.waitForURL(/\/m\/announcements/);
  await expect(khalid.getByRole('button', { name: ar.commsAdmin.ann.new })).toBeVisible();
  await khalid.context().close();

  // ── المالك في اللوحة: من قرأ ومن لم يقرأ، ونشر إعلان ─────────────────────────────
  const a = ar.commsAdmin.ann;
  const manager = await enterAs(browser, 'p-owner', { console: true });
  await manager.goto('/ar/console/announcements');
  await expect(manager.getByRole('heading', { name: a.title, level: 1 })).toBeVisible();
  const owners = manager.getByRole('listitem').filter({ hasText: 'تغيير موعد توزيع الغداء' });
  await expect(owners.getByRole('meter')).toBeVisible();
  await shoot(manager, '08-console-announcements');
  await owners.getByRole('button', { name: a.details }).click();
  const sheet = manager.getByRole('dialog');
  await expect(sheet.getByText(new RegExp(a.notReaders))).toBeVisible();
  await expect(sheet.getByText(new RegExp(a.readers)).first()).toBeVisible();
  await shoot(manager, '09-console-announcement-readers');
  await sheet.getByRole('button', { name: ar.common.close }).first().click();

  await manager.getByLabel(a.fieldTitle).fill('تذكير بموعد الفحص الصحي');
  await manager.getByLabel(a.fieldBody).fill('الفحص الصحي للعاملين يوم الثلاثاء الساعة 9 صباحاً.');
  await manager.getByRole('button', { name: a.post }).click();
  await expect(manager.getByRole('heading', { name: 'تذكير بموعد الفحص الصحي' })).toBeVisible();

  // ── التقرير اليومي وتصديره بضغطة ────────────────────────────────────────────────
  const d = ar.commsAdmin.daily;
  await manager.goto('/ar/console/reports');
  await manager.getByRole('link', { name: d.open }).click();
  await manager.waitForURL(/\/console\/reports\/daily/);
  await expect(manager.getByRole('heading', { name: d.title, level: 1 })).toBeVisible();
  // قبل نهاية الدوام "اليوم حتى الآن"، وبعدها يكون قد حُفظ تلقائياً
  await expect(manager.getByText(new RegExp(`${d.live}|حُفظ تلقائياً`)).first()).toBeVisible();
  await expect(
    manager.locator('section[aria-labelledby="daily-delay"]').getByText(c.reasons.materials),
  ).toBeVisible();
  await shoot(manager, '10-console-daily-today', true);
  await manager.getByRole('group', { name: d.pickDay }).getByRole('button').nth(1).click();
  await expect(manager.getByText(/حُفظ تلقائياً|حفظ تلقائياً/)).toBeVisible();
  await shoot(manager, '11-console-daily-saved', true);
  const [file] = await Promise.all([
    manager.waitForEvent('download'),
    manager.getByRole('button', { name: d.exportExcel }).click(),
  ]);
  expect(file.suggestedFilename()).toMatch(/^tick-daily-\d{4}-\d{2}-\d{2}\.xlsx$/);
  await manager.context().close();

  // ── بالإنجليزية وفي الوضع الداكن: بطاقة أدائي للموظف ──────────────────────────
  const rahim = await enterAs(browser, 'p-rahim', { locale: 'en', width: 390, dark: true });
  await rahim.goto('/en/m/announcements');
  await expect(rahim.getByRole('heading', { name: en.comms.ann.title })).toBeVisible();
  await shoot(rahim, '12-worker-announcements-en-dark');
  await rahim.context().close();
});
