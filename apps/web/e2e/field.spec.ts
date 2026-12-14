import { expect, test, type Browser, type Page } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * المرحلة 18 على شركتي العرض في Supabase المحلي، مع لقطات الشاشات:
 * الموظف: مكانه اليوم ← استراحة بعدّاد ← رجعت ← يقبل طلب تغطية. الاستراحة المتجاوزة حمراء (داكن).
 * الموظفة بالإندونيسية توافق على طلب تبديل. المشرف من الجوال: نقاط فارغة واستراحة متجاوزة.
 * المديرة في اللوحة: اللوحة الحية ← الخريطة الحقيقية مع بديلها النصي ← اعتماد إجازة ← تفعيل جهاز مشترك
 * ← الجهاز: اسم ← رمز خاطئ ← الرمز الصحيح ← شاشة الموظف. وإعدادات الموقع على الخريطة.
 * التشغيل: pnpm --filter @tick/web exec playwright test e2e/field.spec.ts
 */
const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, '..', '..', '..', 'docs', 'design', 'screens', 'phase-18');
const msgs = (l: string) =>
  JSON.parse(
    readFileSync(join(HERE, '..', '..', '..', 'packages', 'i18n', 'messages', `${l}.json`), 'utf8'),
  );
const ar = msgs('ar');
const id = msgs('id');

async function shoot(page: Page, name: string, fullPage = false) {
  await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
  await page.waitForTimeout(400);
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: join(OUT, `${name}.jpg`), type: 'jpeg', quality: 72, fullPage });
}

async function enterAs(
  browser: Browser,
  company: RegExp,
  person: string,
  {
    locale = 'ar',
    width = 1440,
    console = false,
    dark = false,
    geo = false,
  }: { locale?: string; width?: number; console?: boolean; dark?: boolean; geo?: boolean } = {},
) {
  const ctx = await browser.newContext({
    viewport: { width, height: 900 },
    locale: locale === 'ar' ? 'ar-SA' : locale,
    timezoneId: 'Asia/Riyadh',
    reducedMotion: 'reduce',
    colorScheme: dark ? 'dark' : 'light',
    // داخل حدود محطة النخيل في العرض
    ...(geo && {
      permissions: ['geolocation'],
      geolocation: { latitude: 21.42, longitude: 39.82, accuracy: 10 },
    }),
  });
  const page = await ctx.newPage();
  await page.goto(`/${locale}/demo`);
  await page.waitForFunction(() => '__tick' in window);
  await page.getByRole('radio', { name: company }).click();
  const card = page.locator(`[data-person="${person}"]`);
  const buttons = card.getByRole('button');
  await (console ? buttons.last() : buttons.first()).click();
  await page.waitForURL(/\/(m|console)\//);
  return page;
}

test.use({ actionTimeout: 30_000, navigationTimeout: 120_000 });

const MASAR = /المسار|Al-Masar/;
const RIFAD = /رِفاد|Rifad/;

test('field: my shift, live board, map, requests and the shared-device kiosk', async ({
  browser,
}) => {
  test.setTimeout(420_000);
  const f = ar.field;
  const fo = ar.fieldOps;

  // ── الموظف: مكانه اليوم وحالته بضغطة ──────────────────────────────────────────
  const hasan = await enterAs(browser, MASAR, 'f-hasan', { width: 390 });
  await hasan.goto('/ar/m/shift');
  await expect(hasan.getByRole('heading', { name: f.title })).toBeVisible();
  await expect(hasan.getByText('البوابة الشمالية').first()).toBeVisible();
  await expect(hasan.getByRole('link', { name: ar.nav.shift })).toBeVisible();
  // دوامي يحل محل الحضور في الشريط السفلي
  await expect(hasan.locator('nav a[href$="/m/attendance"]')).toHaveCount(0);
  await shoot(hasan, 'ar-light-my-shift');
  await hasan.getByRole('button', { name: new RegExp(f.action.break) }).click();
  await expect(hasan.getByRole('timer')).toBeVisible();
  await expect(hasan.getByText(f.saved.replace('{state}', f.state.break))).toBeVisible();
  await shoot(hasan, 'ar-light-my-shift-break');
  await hasan.getByRole('button', { name: new RegExp(f.action.back) }).click();
  await expect(hasan.getByText(f.state.on_duty).first()).toBeVisible();
  // تسليم الأمس ينتظره: استلمت
  await hasan.getByRole('button', { name: f.handover.receive, exact: true }).click();
  await expect(hasan.getByRole('button', { name: f.handover.receive, exact: true })).toHaveCount(0);
  // طلب التغطية من المشرف: يقبل فينتقل مكانه
  await hasan.getByRole('button', { name: f.cover.accept, exact: true }).click();
  await expect(hasan.locator('#place-title').locator('..')).toContainText('الرصيف 2');
  await hasan.context().close();

  // ── استراحة متجاوزة: أحمر بأيقونة ونص (داكن) ─────────────────────────────────
  const omar = await enterAs(browser, MASAR, 'f-omar', { width: 390, dark: true });
  await omar.goto('/ar/m/shift');
  await expect(omar.getByRole('alert').filter({ hasText: f.breakOverHint })).toBeVisible();
  await shoot(omar, 'ar-dark-my-shift-break-over');
  await omar.context().close();

  // ── الموظفة بالإندونيسية: توافق على طلب التبديل ───────────────────────────────
  const dewi = await enterAs(browser, RIFAD, 'g-dewi', { locale: 'id', width: 390 });
  await dewi.goto('/id/m/shift');
  await expect(dewi.getByText(id.field.requests.peerTitle)).toBeVisible();
  await shoot(dewi, 'id-light-my-shift-swap');
  await dewi.getByRole('button', { name: id.field.requests.peerAccept, exact: true }).click();
  await expect(dewi.getByText(id.field.requests.peerTitle)).toHaveCount(0);
  await dewi.context().close();

  // ──: الرجوع من الاستراحة يحتاج تأكيد زميل بمسح باركود (رِفاد) ─────────────────
  const fr = f.return;
  const irfan = await enterAs(browser, RIFAD, 'g-irfan', { width: 390 });
  // مواصفة التعميم (تعمل بالتوازي) تطفئ وحدة المناوبات في رِفاد ثوانيَ ثم تعيدها: نعيد المحاولة
  await expect(async () => {
    await irfan.goto('/ar/m/shift');
    await expect(irfan.getByText(fr.pendingTitle)).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 60_000 });
  await expect(irfan.getByRole('img', { name: fr.qrAlt })).toBeVisible();
  // ينتظر التأكيد: لا زر "رجعت" ثانٍ ولا إنذار تجاوز
  await expect(irfan.getByRole('button', { name: new RegExp(f.action.back) })).toHaveCount(0);
  await shoot(irfan, 'ar-light-my-shift-return-qr');
  await irfan.context().close();

  // التحضير بالباركود (المشرف لم يحضر بعد؛ يمسح باركود زميله المشرف): الكاميرا مباشرة فقط، بلا رفع صورة
  const rifadSup = await enterAs(browser, RIFAD, 'g-super', { width: 390 });
  await rifadSup.goto('/ar/m/attendance');
  await rifadSup.getByRole('button', { name: ar.attendance.qr.scan }).click();
  const scanDialog = rifadSup.getByRole('dialog');
  await expect(scanDialog.getByText(f.scan.liveOnly)).toBeVisible();
  await expect(scanDialog.locator('input[type="file"]')).toHaveCount(0);
  await shoot(rifadSup, 'ar-light-attendance-qr-scan');
  await rifadSup.context().close();

  // مشرف رِفاد يرى الرجوع المنتظر ويؤكده بضغطة
  const rsup = await enterAs(browser, RIFAD, 'g-super', { width: 390 });
  await expect(async () => {
    await rsup.goto('/ar/m/field');
    await expect(rsup.getByRole('heading', { name: fo.returns.title })).toBeVisible({
      timeout: 5_000,
    });
  }).toPass({ timeout: 60_000 });
  await expect(rsup.getByText(fo.returns.waiting).first()).toBeVisible();
  await shoot(rsup, 'ar-light-field-board-returns');
  await rsup.getByRole('button', { name: fo.returns.confirm, exact: true }).click();
  await expect(rsup.getByRole('heading', { name: fo.returns.title })).toHaveCount(0);
  await rsup.context().close();

  // ── المشرف من الجوال: اللوحة الحية ────────────────────────────────────────────
  const sultan = await enterAs(browser, MASAR, 'f-super', { width: 390 });
  await sultan.goto('/ar/m/team');
  await sultan.getByRole('link', { name: new RegExp(fo.mobileEntry) }).click();
  await expect(sultan.getByText(fo.coverage.empty).first()).toBeVisible();
  await expect(
    sultan.getByText(new RegExp(fo.overdueBy.replace('{time}', ''))).first(),
  ).toBeVisible();
  await shoot(sultan, 'ar-light-field-board-mobile');
  // باركود الحضور الدوّار في جوال المشرف
  await sultan.getByRole('button', { name: fo.qr.show }).click();
  await expect(sultan.getByRole('dialog').getByRole('img', { name: fo.qr.alt })).toBeVisible();
  await shoot(sultan, 'ar-light-field-attendance-qr');
  await sultan.getByRole('dialog').getByRole('button', { name: fo.qr.close }).first().click();
  await sultan.context().close();

  // ── المديرة في اللوحة ─────────────────────────────────────────────────────────
  const manager = await enterAs(browser, MASAR, 'f-manager', { console: true, geo: true });
  await manager.goto('/ar/console/field');
  await expect(manager.getByRole('heading', { name: fo.title })).toBeVisible();
  await expect(manager.getByText(fo.kpi.overdue)).toBeVisible();
  await shoot(manager, 'ar-light-console-field-board');

  // الخريطة الحقيقية + البديل النصي (يبقى ظاهراً حتى لو تعذّرت البلاطات)
  await manager.getByRole('button', { name: fo.tabs.map, exact: true }).click();
  await expect(manager.getByText(fo.map.textAlt)).toBeVisible();
  await expect(manager.getByText(fo.map.boundaryCorners.replace('{n}', '4'))).toBeVisible();
  await expect(manager.getByRole('region', { name: /خريطة/ })).toBeVisible();
  await manager
    .locator('.maplibregl-marker')
    .first()
    .waitFor({ timeout: 20_000 })
    .catch(() => undefined);
  await shoot(manager, 'ar-light-console-field-map', true);

  // اعتماد إجازة عمر
  await manager.getByRole('button', { name: fo.tabs.requests, exact: true }).click();
  await expect(manager.getByText('موعد عائلي خارج المدينة')).toBeVisible();
  await shoot(manager, 'ar-light-console-field-requests');
  await manager.getByRole('button', { name: fo.requests.approve, exact: true }).first().click();
  await expect(manager.getByText('موعد عائلي خارج المدينة')).toHaveCount(0);

  // تفعيل هذا الجهاز كجهاز مشترك: يأخذ مكانه ويخرج المديرة إلى شاشة الأسماء
  await manager.getByRole('button', { name: fo.tabs.kiosks, exact: true }).click();
  await expect(manager.getByText(fo.kiosks.pins)).toBeVisible();
  await expect(manager.getByText(fo.settings.returnConfirm).first()).toBeVisible();
  await shoot(manager, 'ar-light-console-field-kiosks', true);
  await manager.getByRole('button', { name: fo.kiosks.activate }).click();
  await manager.getByLabel(fo.kiosks.name).fill('تابلت البوابة الرئيسية');
  await manager.getByRole('button', { name: fo.kiosks.confirm }).click();
  await manager.waitForURL(/\/ar\/kiosk/);
  const kiosk = manager;
  await expect(kiosk.getByRole('heading', { name: f.kiosk.pickName })).toBeVisible();
  await shoot(kiosk, 'ar-light-kiosk-names');
  await kiosk.getByRole('button', { name: /حسن علي/ }).click();
  await expect(kiosk.getByText(f.kiosk.demoPin)).toBeVisible();
  const press = async (pin: string) => {
    for (const d of pin)
      await kiosk
        .getByRole('button', { name: f.kiosk.digit.replace('{d}', d), exact: true })
        .click();
  };
  await press('1357');
  await expect(kiosk.getByText('رمز خاطئ. باقي 4 محاولات')).toBeVisible();
  await shoot(kiosk, 'ar-light-kiosk-pin-wrong');
  await press('2580');
  await expect(
    kiosk.getByRole('heading', { name: f.kiosk.hello.replace('{name}', 'حسن علي') }),
  ).toBeVisible();
  await expect(kiosk.getByText(f.kiosk.tasks)).toBeVisible();
  await shoot(kiosk, 'ar-light-kiosk-person', true);
  await kiosk.getByRole('button', { name: f.kiosk.done, exact: true }).click();
  await expect(kiosk.getByRole('heading', { name: f.kiosk.pickName })).toBeVisible();
  // إيقاف وضع الجهاز: يُمسح الرمز من التابلت
  await kiosk.getByRole('button', { name: f.kiosk.leave }).click();
  await kiosk.getByRole('dialog').getByRole('button', { name: f.kiosk.leave }).click();
  await kiosk.waitForURL(/\/ar\/login/);
  expect(await kiosk.evaluate(() => localStorage.getItem('tick.kiosk.token'))).toBeNull();
  await kiosk.context().close();

  // ── إعدادات الموقع: الحدود على الخريطة الحقيقية ────────────────────────────────
  const owner = await enterAs(browser, MASAR, 'f-owner', { console: true });
  await owner.goto('/ar/console/site');
  await expect(owner.getByRole('region', { name: /حدود|خريطة|دائرة/ }).first()).toBeVisible();
  await owner
    .locator('.maplibregl-canvas')
    .waitFor({ timeout: 20_000 })
    .catch(() => undefined);
  await shoot(owner, 'ar-light-site-map');
  // طرق التحضير في إعدادات الشركة
  await owner.goto('/ar/console/company');
  const methods = owner.getByRole('group', { name: ar.console.company.attendance.methods });
  await expect(methods).toBeVisible();
  await methods.scrollIntoViewIfNeeded();
  await shoot(owner, 'ar-light-console-attendance-methods');
  await owner.context().close();
});
