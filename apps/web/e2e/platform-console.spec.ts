import { expect, test, type Browser, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nextWindow, totp } from './totp';

/**
 * المرحلة 15 على Supabase المحلي، مع لقطات الشاشات:
 * مسؤول المنصة يفعّل التحقق بخطوتين ← ينشئ شركة ← مديرها يرسل طلب دعم بإذن 24 ساعة ← المسؤول يرى التنبيه
 * ويسجّل العقد ويرد ← يحفظ قالباً في المكتبة ← ينشر إعلاناً يراه المدير ← دخول طوارئ بكلمة السر ← السجل والتصدير،
 * ثم جلسة جديدة تطلب رمز التطبيق.
 * التشغيل: pnpm --filter @tick/web exec playwright test e2e/platform-console.spec.ts
 */
const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, '..', '..', '..', 'docs', 'design', 'screens', 'phase-15');
const MAILPIT = 'http://127.0.0.1:54324';
const ar = JSON.parse(
  readFileSync(join(HERE, '..', '..', '..', 'packages', 'i18n', 'messages', 'ar.json'), 'utf8'),
);
const run = Date.now().toString(36);
const ADMIN = `owner-${run}@e2e.test`;
const BOSS = `manager-${run}@e2e.test`;
const PASSWORD = 'tick-e2e-password';
const COMPANY = `مؤسسة الواحة ${run}`;

async function shoot(page: Page, name: string) {
  await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({
    path: join(OUT, `${name}.jpg`),
    type: 'jpeg',
    quality: 72,
    fullPage: true,
  });
}

async function codeFor(email: string): Promise<string> {
  for (let i = 0; i < 30; i++) {
    const list = await (
      await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)
    ).json();
    const id = list.messages?.[0]?.ID;
    if (id) {
      const msg = await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json();
      const m = /\b(\d{6})\b/.exec(msg.Text ?? msg.HTML ?? '');
      if (m) return m[1]!;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`no email for ${email}`);
}

function makePlatformAdmin(email: string) {
  execFileSync('docker', [
    'exec',
    'supabase_db_tick',
    'psql',
    '-U',
    'postgres',
    '-c',
    `insert into public.platform_admins (user_id) select public.user_id_for_email('${email}')`,
  ]);
}

async function newPage(browser: Browser, width = 1280) {
  const ctx = await browser.newContext({
    viewport: { width, height: 900 },
    locale: 'ar-SA',
    timezoneId: 'Asia/Riyadh',
    reducedMotion: 'reduce',
    colorScheme: 'light',
  });
  return ctx.newPage();
}

async function profileAndPermissions(page: Page, name: string, title: string) {
  await expect(page).toHaveURL(/\/ar\/start\/profile/);
  await page.getByLabel(ar.profileSetup.name).fill(name);
  await page.getByLabel(ar.profileSetup.phone).fill('+966 50 123 4567');
  await page.getByLabel(ar.profileSetup.jobTitle).fill(title);
  await page.getByLabel(ar.profileSetup.privacy).check();
  await page.getByRole('button', { name: ar.profileSetup.continue }).click();
  await expect(page).toHaveURL(/\/ar\/welcome\?skip=data/);
  for (let i = 0; i < 3; i++)
    await page.getByRole('button', { name: ar.permissions.notNow }).click();
}

test.use({ actionTimeout: 20_000, navigationTimeout: 30_000 });

function riyadhDatePlus(days: number) {
  return new Date(Date.now() + 3 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10);
}

test('platform console: two-step, contract, support, templates, announcement, emergency and log', async ({
  browser,
}) => {
  test.setTimeout(420_000);

  // ── صاحب المنصة: حساب بكلمة سر ← العلامة ← التحقق بخطوتين ─────────────────────
  const admin = await newPage(browser);
  await admin.goto('/ar/signup');
  await admin.waitForLoadState('networkidle');
  await admin.locator('input[type=email]').fill(ADMIN);
  await admin.locator('input[autocomplete=new-password]').fill(PASSWORD);
  await admin.getByRole('button', { name: ar.signup.create }).click();
  await admin.locator('input[autocomplete=one-time-code]').fill(await codeFor(ADMIN));
  await profileAndPermissions(admin, 'سارة القحطاني', 'صاحبة المنصة');
  makePlatformAdmin(ADMIN);

  await admin.goto('/ar/platform');
  await expect(admin.getByRole('heading', { name: ar.platform.mfa.enrollTitle })).toBeVisible();
  const secret = (await admin.getByTestId('totp-secret').innerText()).trim();
  await shoot(admin, 'ar-light-mfa-enroll');
  await admin.getByLabel(ar.platform.mfa.code).fill('000000');
  await admin.getByRole('button', { name: ar.platform.mfa.verify }).click();
  await expect(admin.getByText(ar.platform.mfa.errors.code, { exact: true })).toBeVisible();
  await admin.getByLabel(ar.platform.mfa.code).fill(totp(secret));
  await admin.getByRole('button', { name: ar.platform.mfa.verify }).click();
  await expect(admin.getByRole('heading', { name: ar.platform.nav.overview })).toBeVisible();

  // ── شركة جديدة ودعوة مديرها ──────────────────────────────────────────────────
  await admin.getByText(ar.platform.newCompany, { exact: true }).click();
  await admin.getByLabel(ar.wizard.about.name).fill(COMPANY);
  await admin.getByLabel(ar.wizard.about.seats).fill('2');
  await admin.getByRole('button', { name: ar.wizard.types.logistics }).click();
  await admin.getByRole('button', { name: ar.wizard.next }).click();
  await admin
    .getByRole('textbox', { name: ar.wizard.sites.name.replace('{n}', '1') })
    .fill('المستودع الرئيسي');
  await admin.getByRole('button', { name: ar.wizard.next }).click();
  await admin.getByRole('button', { name: ar.wizard.next }).click();
  await admin.getByRole('button', { name: ar.wizard.create }).click();
  await admin.getByLabel(ar.platform.manager.email).fill(BOSS);
  await admin.getByRole('button', { name: ar.platform.manager.create }).click();
  const shown = admin.locator('p.font-mono').first();
  await expect(shown).toBeVisible();
  const bossCode = (await shown.innerText()).replace(/\s/g, '');
  await admin.getByRole('button', { name: ar.wizard.backToPlatform }).click();
  await expect(admin.getByRole('heading', { name: new RegExp(COMPANY) })).toBeVisible();
  await expect(admin).toHaveURL(/\/platform\/companies\/[0-9a-f-]{36}/);
  const companyUrl = admin.url();

  // ── مدير الشركة ينضم ويرسل طلب دعم بإذن 24 ساعة ───────────────────────────────
  const boss = await newPage(browser);
  await boss.goto(`/ar/join/${bossCode}`);
  await boss.getByText(ar.join.createAccount, { exact: true }).click();
  await boss.waitForLoadState('networkidle');
  await boss.getByRole('button', { name: ar.signup.useCode }).click();
  await boss.locator('input[type=email]').fill(BOSS);
  await boss.getByRole('button', { name: ar.login.sendCode }).click();
  await boss.locator('input[autocomplete=one-time-code]').fill(await codeFor(BOSS));
  await profileAndPermissions(boss, 'خالد العتيبي', 'مدير العمليات');
  await boss.getByRole('button', { name: ar.join.submit }).click();
  await expect(boss).toHaveURL(/\/ar\/m\/first-day/);

  // لوحة المنصة مغلقة على غير صاحبها
  await boss.goto('/ar/platform');
  await expect(boss.getByText(ar.platform.notAllowed, { exact: true })).toBeVisible();

  await boss.goto('/ar/console/support');
  await expect(boss.getByText(ar.supportDesk.empty, { exact: true })).toBeVisible();
  await boss.getByRole('button', { name: ar.supportDesk.new }).first().click();
  const dlg = boss.getByRole('dialog');
  await dlg.getByLabel(ar.supportDesk.subject).fill('الجداول لا تولّد مهام الصباح');
  await dlg.getByLabel(ar.supportDesk.body).fill('منذ أمس لا تظهر مهام وردية الصباح للموظفين.');
  await dlg.getByText(ar.supportDesk.grant, { exact: true }).click();
  await shoot(boss, 'ar-light-console-support-new');
  await dlg.getByRole('button', { name: ar.supportDesk.send }).click();
  await expect(boss.getByText(/وصول ممنوح حتى/)).toBeVisible();

  // ── صاحب المنصة: العقد ينتهي بعد 5 أيام ← تنبيه في النظرة العامة ─────────────────
  await admin.goto(companyUrl);
  await admin.getByRole('tab', { name: ar.platform.company.tabs.contract }).click();
  await admin.getByLabel(ar.platform.contract.starts).fill(riyadhDatePlus(-360));
  await admin.getByLabel(ar.platform.contract.ends).fill(riyadhDatePlus(5));
  await admin.getByLabel(ar.platform.contract.contactName).fill('خالد العتيبي');
  await admin.getByLabel(ar.platform.contract.contactPhone).fill('+966 55 444 3322');
  await admin.getByLabel(ar.platform.contract.monthly).fill('1500');
  await admin.getByText(ar.platform.contract.autoSuspend, { exact: true }).click();
  await admin.getByRole('button', { name: ar.platform.contract.save }).click();
  await expect(admin.getByText(ar.platform.company.saved, { exact: true })).toBeVisible();
  await shoot(admin, 'ar-light-platform-contract');

  await admin.getByRole('tab', { name: ar.platform.company.tabs.overview }).click();
  await shoot(admin, 'ar-light-platform-company');
  await admin.getByRole('tab', { name: ar.platform.company.tabs.members }).click();
  await expect(admin.getByText('خالد العتيبي').first()).toBeVisible();
  await shoot(admin, 'ar-light-platform-members');
  await admin.getByRole('tab', { name: ar.platform.company.tabs.settings }).click();
  await shoot(admin, 'ar-light-platform-settings');

  await admin.goto('/ar/platform');
  await expect(admin.getByText(new RegExp(`ينتهي عقد ${COMPANY}`))).toBeVisible();
  await expect(admin.getByText(new RegExp(`${COMPANY}: طلب دعم مفتوح`))).toBeVisible();
  await shoot(admin, 'ar-light-platform-overview');

  await admin.goto('/ar/platform/companies');
  await admin.getByRole('searchbox', { name: ar.platform.companies.search }).fill(run);
  await expect(admin.getByRole('cell', { name: new RegExp(COMPANY) })).toBeVisible();
  await shoot(admin, 'ar-light-platform-companies');

  // ── الرد على طلب الدعم ───────────────────────────────────────────────────────
  await admin.goto('/ar/platform/support');
  // تشغيلات سابقة قد تترك طلبات بنفس الموضوع: طلب شركة هذا التشغيل
  await admin
    .getByRole('button', { name: new RegExp(`الجداول لا تولّد مهام الصباح.*${run}`) })
    .click();
  await admin.getByLabel(ar.platform.support.reply).fill('أبشر، أراجع جدول الوردية الآن.');
  await admin.getByRole('button', { name: ar.platform.support.send }).click();
  await expect(admin.getByText('أبشر، أراجع جدول الوردية الآن.')).toBeVisible();
  await shoot(admin, 'ar-light-platform-support');

  await boss.reload();
  await boss.getByRole('button', { name: /الجداول لا تولّد مهام الصباح/ }).click();
  await expect(boss.getByText('أبشر، أراجع جدول الوردية الآن.')).toBeVisible();
  await expect(boss.getByText(ar.supportDesk.team).first()).toBeVisible();
  await shoot(boss, 'ar-light-console-support-thread');

  // ── مكتبة القوالب ────────────────────────────────────────────────────────────
  await admin.goto('/ar/platform/templates');
  await admin.getByLabel(ar.platform.templates.pickCompany).selectOption({ label: COMPANY });
  await admin.getByRole('button', { name: ar.platform.templates.saveToLibrary }).first().click();
  await expect(
    admin.getByText(ar.platform.templates.savedToLibrary, { exact: true }),
  ).toBeVisible();
  await shoot(admin, 'ar-light-platform-templates');

  // ── إعلان يظهر في لوحة المدير ────────────────────────────────────────────────
  await admin.goto('/ar/platform/announcements');
  await admin.getByLabel(ar.platform.announce.body).fill('صيانة الليلة 11 مساءً لمدة نصف ساعة.');
  await admin.getByRole('button', { name: ar.platform.announce.tones.warning }).click();
  await admin.getByRole('button', { name: ar.platform.announce.publish }).click();
  await expect(admin.getByText(ar.platform.announce.published, { exact: true })).toBeVisible();
  await shoot(admin, 'ar-light-platform-announcement');
  await boss.goto('/ar/console/overview');
  await expect(boss.getByText('صيانة الليلة 11 مساءً لمدة نصف ساعة.')).toBeVisible();
  await shoot(boss, 'ar-light-console-announcement');

  // ── دخول الطوارئ: كلمة السر أولاً ────────────────────────────────────────────
  await admin.goto(companyUrl);
  await admin.getByRole('button', { name: ar.platform.emergency, exact: true }).click();
  await admin.getByLabel(ar.platform.reason).fill('المدير أبلغ عن توقف الجداول');
  await admin
    .getByRole('textbox', { name: ar.platform.password, exact: true })
    .fill('not-the-password');
  await admin.getByRole('button', { name: ar.platform.emergencyEnter }).click();
  await expect(admin.getByText(ar.platform.errors.wrongPassword, { exact: true })).toBeVisible();
  await shoot(admin, 'ar-light-platform-emergency');
  await admin.getByRole('textbox', { name: ar.platform.password, exact: true }).fill(PASSWORD);
  await admin.getByRole('button', { name: ar.platform.emergencyEnter }).click();
  await expect(admin).toHaveURL(/\/ar\/console\/overview/);
  await expect(admin.getByText(ar.platform.visiting, { exact: true })).toBeVisible();
  await admin.getByRole('button', { name: ar.platform.leave }).click();
  await expect(admin).toHaveURL(/\/ar\/platform/);

  await admin.goto(companyUrl);
  await admin.getByRole('tab', { name: ar.platform.company.tabs.visits }).click();
  await expect(admin.getByText('السبب: المدير أبلغ عن توقف الجداول')).toBeVisible();
  await shoot(admin, 'ar-light-platform-visits');
  await admin.getByRole('tab', { name: ar.platform.company.tabs.data }).click();
  const [file] = await Promise.all([
    admin.waitForEvent('download'),
    admin.getByRole('button', { name: ar.platform.company.exportButton }).click(),
  ]);
  expect(file.suggestedFilename()).toMatch(/\.xlsx$/);

  await admin.goto('/ar/platform/log');
  await expect(admin.getByText(ar.platform.log.actions.company_emergency).first()).toBeVisible();
  await expect(admin.getByText(ar.platform.log.actions.company_export).first()).toBeVisible();
  await shoot(admin, 'ar-light-platform-log');
  const [logFile] = await Promise.all([
    admin.waitForEvent('download'),
    admin.getByRole('button', { name: ar.platform.log.exportXlsx }).click(),
  ]);
  expect(logFile.suggestedFilename()).toMatch(/^platform-log-.*\.xlsx$/);

  await admin.setViewportSize({ width: 390, height: 844 });
  await admin.goto('/ar/platform');
  await expect(admin.getByRole('heading', { name: ar.platform.nav.overview })).toBeVisible();
  await shoot(admin, 'ar-light-platform-overview-mobile');

  // ── جلسة جديدة: كلمة السر ثم رمز التطبيق ──────────────────────────────────────
  const again = await newPage(browser);
  await again.goto('/ar/login');
  await again.waitForLoadState('networkidle');
  await again.locator('input[type=email]').fill(ADMIN);
  await again.locator('input[autocomplete=current-password]').fill(PASSWORD);
  await again.getByRole('button', { name: ar.login.signIn, exact: true }).click();
  await expect(again).not.toHaveURL(/\/login/);
  await again.goto('/ar/platform');
  await expect(again.getByRole('heading', { name: ar.platform.mfa.challengeTitle })).toBeVisible();
  await shoot(again, 'ar-light-mfa-challenge');
  await nextWindow();
  await again.getByLabel(ar.platform.mfa.code).fill(totp(secret));
  await again.getByRole('button', { name: ar.platform.mfa.verify }).click();
  await expect(again.getByRole('heading', { name: ar.platform.nav.overview })).toBeVisible();

  // الإنجليزي بالوضع الداكن
  await again.evaluate(() =>
    localStorage.setItem(
      'tick:prefs',
      JSON.stringify({ theme: 'dark', highContrast: false, fontScale: 1, urgentSound: true }),
    ),
  );
  await again.emulateMedia({ colorScheme: 'dark' });
  await again.goto('/en/platform');
  await expect(again.getByRole('heading', { name: 'Overview' })).toBeVisible();
  await shoot(again, 'en-dark-platform-overview');
});
