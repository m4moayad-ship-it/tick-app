import { expect, test, type Browser, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { totp } from './totp';

/**
 * المرحلة 14 ( معدّل) من أولها لآخرها على Supabase المحلي، مع لقطات الشاشات:
 * مسؤول المنصة يسجّل ← يُمنح العلامة ← ينشئ الشركة بحد مقاعد ← يدعو مديرها، ثم المدير ينضم ويرى العدّاد
 * ويصدر رمز فريق، والموظف يطلب الانضمام ← المدير يقبل ← قائمة أول يوم، ثم إذن الوصول ودخول الطوارئ المسجّل.
 * التشغيل: pnpm --filter @tick/web exec playwright test e2e/onboarding.spec.ts
 */
const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, '..', '..', '..', 'docs', 'design', 'screens', 'phase-14');
const MAILPIT = 'http://127.0.0.1:54324';
const ar = JSON.parse(
  readFileSync(join(HERE, '..', '..', '..', 'packages', 'i18n', 'messages', 'ar.json'), 'utf8'),
);
const run = Date.now().toString(36);
const ADMIN = `admin-${run}@e2e.test`;
const BOSS = `boss-${run}@e2e.test`;
const WORKER = `worker-${run}@e2e.test`;
const COMPANY = 'مؤسسة الأفق للخدمات';

async function shoot(page: Page, name: string) {
  // لقطات المرحلة 14 سجلّ لتلك المرحلة: لا تُستبدل بشاشات المراحل اللاحقة
  if (existsSync(join(OUT, `${name}.jpg`))) return;
  await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
  await page.waitForTimeout(400);
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({
    path: join(OUT, `${name}.jpg`),
    type: 'jpeg',
    quality: 72,
    fullPage: true,
  });
}

/** رمز الإيميل من Mailpit (كل الرسائل المحلية تصل هناك). */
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

/** علامة مسؤول المنصة تُمنح من القاعدة فقط (لا واجهة لها): هنا عبر psql في حاوية Supabase المحلية. */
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

async function newPage(browser: Browser, width = 390) {
  const ctx = await browser.newContext({
    viewport: { width, height: 844 },
    locale: 'ar-SA',
    timezoneId: 'Asia/Riyadh',
    reducedMotion: 'reduce',
    colorScheme: 'light',
  });
  return ctx.newPage();
}

async function answerProfile(page: Page, name: string, title: string) {
  await expect(page).toHaveURL(/\/ar\/start\/profile/);
  await page.getByLabel(ar.profileSetup.name).fill(name);
  await page.getByLabel(ar.profileSetup.phone).fill('+966 50 123 4567');
  await page.getByLabel(ar.profileSetup.jobTitle).fill(title);
}

async function skipPermissions(page: Page) {
  await expect(page).toHaveURL(/\/ar\/welcome\?skip=data/);
  for (let i = 0; i < 3; i++)
    await page.getByRole('button', { name: ar.permissions.notNow }).click();
}

/** حساب جديد برمز الإيميل ثم أسئلة الملف وتمهيد الأذونات. */
async function signUpWithCode(page: Page, email: string, name: string, title: string) {
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: ar.signup.useCode }).click();
  await page.locator('input[type=email]').fill(email);
  await page.getByRole('button', { name: ar.login.sendCode }).click();
  await page.locator('input[autocomplete=one-time-code]').fill(await codeFor(email));
  await answerProfile(page, name, title);
  await page.getByLabel(ar.profileSetup.privacy).check();
  await page.getByRole('button', { name: ar.profileSetup.continue }).click();
  await skipPermissions(page);
}

async function shownCode(page: Page) {
  const shown = page.locator('p.font-mono').first();
  await expect(shown).toBeVisible();
  const code = (await shown.innerText()).replace(/\s/g, '');
  expect(code).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
  return code;
}

test('platform admin creates a company, its manager runs the team, access and emergency are logged', async ({
  browser,
}) => {
  test.setTimeout(300_000);

  // ── مسؤول المنصة: التسجيل بكلمة سر ─────────────────────────────────────────
  const admin = await newPage(browser);
  await admin.goto('/ar/signup');
  await admin.waitForLoadState('networkidle');
  await admin.locator('input[type=email]').fill(ADMIN);
  await admin.locator('input[autocomplete=new-password]').fill('tick-e2e-password');
  await shoot(admin, 'ar-light-signup');
  await admin.getByRole('button', { name: ar.signup.create }).click();
  const otp = admin.locator('input[autocomplete=one-time-code]');
  await expect(otp).toBeVisible();
  await shoot(admin, 'ar-light-signup-code');
  await otp.fill(await codeFor(ADMIN));
  await answerProfile(admin, 'سارة القحطاني', 'مسؤولة المنصة');
  await admin.getByRole('button', { name: ar.profileSetup.genders.female }).click();
  await shoot(admin, 'ar-light-profile');
  await admin.getByRole('button', { name: ar.profileSetup.continue }).click();
  await expect(admin.locator('main [role=alert]')).toHaveText(ar.profileSetup.errors.privacy);
  await admin.getByLabel(ar.profileSetup.privacy).check();
  await admin.getByRole('button', { name: ar.profileSetup.continue }).click();
  await skipPermissions(admin);

  // المستخدم العادي لا يرى إنشاء شركة ( معدّل)
  await expect(admin).toHaveURL(/\/ar\/start$/);
  await expect(admin.getByText(ar.start.joinTitle, { exact: true })).toBeVisible();
  await expect(admin.getByText(ar.start.platformTitle, { exact: true })).toHaveCount(0);
  await shoot(admin, 'ar-light-start');

  // ── لوحة المنصة ← شركة جديدة ─────────────────────────────────────────────────
  makePlatformAdmin(ADMIN);
  await admin.setViewportSize({ width: 1280, height: 900 });
  await admin.reload();
  await admin.getByText(ar.start.platformTitle, { exact: true }).click();
  // التحقق بخطوتين إلزامي لمسؤول المنصة
  const secret = (await admin.getByTestId('totp-secret').innerText()).trim();
  await admin.getByLabel(ar.platform.mfa.code).fill(totp(secret));
  await admin.getByRole('button', { name: ar.platform.mfa.verify }).click();
  await expect(admin.getByRole('heading', { name: ar.platform.nav.overview })).toBeVisible();
  await admin.getByText(ar.platform.newCompany, { exact: true }).click();
  await admin.getByLabel(ar.wizard.about.name).fill(COMPANY);
  await admin.getByLabel(ar.wizard.about.seats).fill('5');
  await admin.getByRole('button', { name: ar.wizard.types.logistics }).click();
  await shoot(admin, 'ar-light-wizard-about');
  await admin.getByRole('button', { name: ar.wizard.next }).click();
  await admin
    .getByRole('textbox', { name: ar.wizard.sites.name.replace('{n}', '1') })
    .fill('المستودع الرئيسي');
  await admin.getByRole('button', { name: ar.wizard.sites.add }).click();
  await admin
    .getByRole('textbox', { name: ar.wizard.sites.name.replace('{n}', '2') })
    .fill('مكتب الرياض');
  await shoot(admin, 'ar-light-wizard-sites');
  await admin.getByRole('button', { name: ar.wizard.next }).click();
  await admin.getByLabel(ar.wizard.hours.start).fill('22:00');
  await admin.getByLabel(ar.wizard.hours.end).fill('06:00');
  await expect(admin.getByText(ar.wizard.hours.overnight, { exact: true })).toBeVisible();
  await shoot(admin, 'ar-light-wizard-hours');
  await admin.getByRole('button', { name: ar.wizard.next }).click();
  await admin
    .getByLabel(ar.wizard.templates.welcome)
    .fill('الحضور قبل الدوام بعشر دقائق، والسترة العاكسة إلزامية في المستودع.');
  await shoot(admin, 'ar-light-wizard-templates');
  await admin.getByRole('button', { name: ar.wizard.create }).click();
  await admin.getByLabel(ar.platform.manager.email).fill(BOSS);
  await admin.getByLabel(ar.platform.manager.name).fill('خالد العتيبي');
  await shoot(admin, 'ar-light-wizard-done');
  await admin.getByRole('button', { name: ar.platform.manager.create }).click();
  const bossCode = await shownCode(admin);
  await shoot(admin, 'ar-light-wizard-manager-invite');
  await admin.getByRole('button', { name: ar.wizard.backToPlatform }).click();
  await expect(admin.getByRole('heading', { name: new RegExp(COMPANY) })).toBeVisible();
  await expect(admin).toHaveURL(/\/platform\/companies\/[0-9a-f-]{36}/);
  const companyUrl = admin.url();
  await shoot(admin, 'ar-light-platform');

  // ── مدير الشركة: الرابط ← حساب ← ينضم مالكاً ──────────────────────────────────
  const boss = await newPage(browser, 1280);
  await boss.goto(`/ar/join/${bossCode}`);
  await expect(boss.getByText(ar.join.guestTitle, { exact: true })).toBeVisible();
  await shoot(boss, 'ar-light-join-guest');
  await boss.getByText(ar.join.createAccount, { exact: true }).click();
  await signUpWithCode(boss, BOSS, 'خالد العتيبي', 'مدير العمليات');
  await expect(boss.getByRole('heading', { name: new RegExp(COMPANY) })).toBeVisible();
  await shoot(boss, 'ar-light-join-confirm');
  await boss.getByRole('button', { name: ar.join.submit }).click();
  await expect(boss).toHaveURL(/\/ar\/m\/first-day/);

  // عدّاد المقاعد ورمز فريق
  await boss.goto('/ar/console/people');
  await expect(boss.getByText('1 من 5 موظفاً (حد العقد)')).toBeVisible();
  await boss.getByRole('button', { name: ar.console.people.invite }).click();
  const dialog = boss.getByRole('dialog');
  await dialog.getByRole('radio', { name: new RegExp(ar.invites.kinds.team.title) }).click();
  await shoot(boss, 'ar-light-console-invite');
  await dialog.getByRole('button', { name: ar.invites.create }).click();
  const teamCode = await shownCode(boss);
  await shoot(boss, 'ar-light-console-invite-code');

  // ── الموظف: طلب انضمام ← قبول المدير ← أول يوم ───────────────────────────────
  const worker = await newPage(browser);
  await worker.goto(`/ar/join/${teamCode}`);
  await worker.getByText(ar.join.createAccount, { exact: true }).click();
  await signUpWithCode(worker, WORKER, 'أحمد الشهري', 'أمين مستودع');
  await expect(worker.getByRole('heading', { name: new RegExp(COMPANY) })).toBeVisible();
  await worker.getByRole('button', { name: ar.join.request }).click();
  await expect(worker.getByText(ar.join.pendingTitle, { exact: true })).toBeVisible();
  await shoot(worker, 'ar-light-join-pending');

  await boss.goto('/ar/console/people');
  await expect(
    boss.getByRole('region', { name: /طلبات الانضمام/ }).getByText('أحمد الشهري'),
  ).toBeVisible();
  await shoot(boss, 'ar-light-console-join-requests');
  await boss.getByRole('button', { name: ar.joinRequests.approve }).click();
  await expect(boss.getByRole('button', { name: ar.joinRequests.approve })).toHaveCount(0);

  await worker.goto('/ar/start');
  await worker.getByRole('button', { name: ar.start.openCompany }).click();
  await expect(worker).toHaveURL(/\/ar\/m\/first-day/);
  await expect(worker.getByText(ar.firstDay.items.intro, { exact: true })).toBeVisible();
  await expect(worker.getByText('خالد العتيبي').first()).toBeVisible();
  await shoot(worker, 'ar-light-first-day');

  // ── الوصول: المدير يلغي إذن الإعداد ← دخول عادي مرفوض ← طوارئ مسجّل ─────────────
  await boss.goto('/ar/console/company');
  await expect(boss.getByText(ar.companyAccess.title, { exact: true })).toBeVisible();
  await boss.getByRole('button', { name: ar.companyAccess.revoke }).click();
  await expect(boss.getByText(ar.companyAccess.noGrant, { exact: true })).toBeVisible();
  await shoot(boss, 'ar-light-console-platform-access');

  await admin.goto(companyUrl);
  await admin.getByRole('button', { name: ar.platform.enter, exact: true }).click();
  await expect(admin.getByText(ar.platform.errors.notGranted, { exact: true })).toBeVisible();
  await admin.getByRole('button', { name: ar.platform.emergency, exact: true }).click();
  await admin.getByLabel(ar.platform.reason).fill('العميل أبلغ عن توقف الجداول');
  await admin
    .getByRole('textbox', { name: ar.platform.password, exact: true })
    .fill('tick-e2e-password');
  await shoot(admin, 'ar-light-platform-emergency');
  await admin.getByRole('button', { name: ar.platform.emergencyEnter }).click();
  await expect(admin).toHaveURL(/\/ar\/console\/overview/);
  await expect(admin.getByText(ar.platform.visiting, { exact: true })).toBeVisible();
  await shoot(admin, 'ar-light-console-platform-visit');
  await admin.getByRole('button', { name: ar.platform.leave }).click();
  await expect(admin).toHaveURL(/\/ar\/platform/);

  await boss.goto('/ar/console/audit');
  await expect(boss.getByText('دخول طوارئ من مسؤول المنصة').first()).toBeVisible();
  await shoot(boss, 'ar-light-console-audit-emergency');
});

test('English sign-up and join screens', async ({ browser }) => {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    colorScheme: 'dark',
    reducedMotion: 'reduce',
  });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem(
        'tick:prefs',
        JSON.stringify({ theme: 'dark', highContrast: false, fontScale: 1, urgentSound: true }),
      );
    } catch {
      // بدون تخزين
    }
  });
  const page = await ctx.newPage();
  await page.goto('/en/signup');
  await expect(page.locator('input[type=email]')).toBeVisible();
  await shoot(page, 'en-dark-signup');
  await page.goto('/en/join/ABC23X');
  await expect(page.getByRole('heading')).toBeVisible();
  await shoot(page, 'en-dark-join-guest');
});
