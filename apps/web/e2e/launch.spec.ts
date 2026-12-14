import { expect, test, type Browser, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nextWindow, totp } from './totp';

/**
 * المرحلة 20 على Supabase المحلي، مع لقطات الشاشات:
 * صاحب المنصة: جهاز ثانٍ ← رموز احتياطية ← صحة النظام ← جلسة جديدة بلا جوال تدخل برمز احتياطي.
 * العامة: الخصوصية والشروط (مسودة) وروابطها في التسجيل. مدير الشركة: دليل البداية واسم السلسلة بلغات أخرى.
 * الموظف: تعليق بلا اتصال يُحفظ ثم يُرسل.
 * التشغيل: pnpm --filter @tick/web exec playwright test e2e/launch.spec.ts
 */
const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, '..', '..', '..', 'docs', 'design', 'screens', 'phase-20');
const msgs = (l: string) =>
  JSON.parse(
    readFileSync(join(HERE, '..', '..', '..', 'packages', 'i18n', 'messages', `${l}.json`), 'utf8'),
  );
const ar = msgs('ar');
const en = msgs('en');
const MAILPIT = 'http://127.0.0.1:54324';
const run = Date.now().toString(36);
const ADMIN = `launch-${run}@e2e.test`;
const PASSWORD = 'tick-e2e-password';

async function shoot(page: Page, name: string, fullPage = true) {
  await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: join(OUT, `${name}.jpg`), type: 'jpeg', quality: 72, fullPage });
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

async function newPage(
  browser: Browser,
  {
    width = 1280,
    locale = 'ar',
    dark = false,
  }: { width?: number; locale?: string; dark?: boolean } = {},
) {
  const ctx = await browser.newContext({
    viewport: { width, height: 900 },
    locale: locale === 'ar' ? 'ar-SA' : locale,
    timezoneId: 'Asia/Riyadh',
    reducedMotion: 'reduce',
    colorScheme: dark ? 'dark' : 'light',
  });
  return ctx.newPage();
}

async function enterAs(browser: Browser, person: string, console = false, width = 1440) {
  const page = await newPage(browser, { width });
  await page.goto('/ar/demo');
  await page.waitForFunction(() => '__tick' in window);
  await page.getByRole('radio', { name: /الضيافة/ }).click();
  const buttons = page.locator(`[data-person="${person}"]`).getByRole('button');
  await (console ? buttons.last() : buttons.first()).click();
  await page.waitForURL(/\/(m|console)\//);
  return page;
}

test.use({ actionTimeout: 20_000, navigationTimeout: 60_000 });

test('platform: second device, recovery codes, system health and sign-in with a recovery code', async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const s = ar.platform.security;
  const mfa = ar.platform.mfa;

  // ── حساب صاحب المنصة بالتحقق بخطوتين ──────────────────────────────────────────
  const admin = await newPage(browser);
  await admin.goto('/ar/signup');
  await admin.waitForLoadState('networkidle');
  await expect(admin.getByTestId('legal-links')).toBeVisible();
  await admin.locator('input[type=email]').fill(ADMIN);
  await admin.locator('input[autocomplete=new-password]').fill(PASSWORD);
  await admin.getByRole('button', { name: ar.signup.create }).click();
  await admin.locator('input[autocomplete=one-time-code]').fill(await codeFor(ADMIN));
  await expect(admin).toHaveURL(/\/ar\/start\/profile/);
  await admin.getByLabel(ar.profileSetup.name).fill('سارة القحطاني');
  await admin.getByLabel(ar.profileSetup.phone).fill('+966 50 123 4567');
  await admin.getByLabel(ar.profileSetup.jobTitle).fill('صاحبة المنصة');
  await admin.getByLabel(ar.profileSetup.privacy).check();
  await admin.getByRole('button', { name: ar.profileSetup.continue }).click();
  await expect(admin).toHaveURL(/\/ar\/welcome\?skip=data/);
  execFileSync('docker', [
    'exec',
    'supabase_db_tick',
    'psql',
    '-U',
    'postgres',
    '-c',
    `insert into public.platform_admins (user_id) select public.user_id_for_email('${ADMIN}')`,
  ]);
  await admin.goto('/ar/platform');
  const first = (await admin.getByTestId('totp-secret').innerText()).trim();
  await admin.getByLabel(mfa.code).fill(totp(first));
  await admin.getByRole('button', { name: mfa.verify }).click();
  await expect(admin.getByRole('heading', { name: ar.platform.nav.overview })).toBeVisible();
  // تنبيه النظرة العامة: لا رموز احتياطية وجهاز واحد
  await expect(admin.getByRole('link', { name: ar.platform.nav.security }).first()).toBeVisible();

  // ── الأمان: جهاز ثانٍ ─────────────────────────────────────────────────────────
  await admin.goto('/ar/platform/security');
  await expect(admin.getByRole('heading', { name: s.title, level: 1 })).toBeVisible();
  await expect(admin.getByTestId('devices').locator('li')).toHaveCount(1);
  await admin.getByRole('button', { name: s.addDevice }).click();
  await admin.getByLabel(s.deviceName).fill('جوال الاحتياط');
  await admin.locator('form').getByRole('button', { name: s.addDevice }).click();
  const second = (await admin.getByTestId('totp-secret').innerText()).trim();
  expect(second).not.toBe(first);
  await admin.getByLabel(mfa.code).fill(totp(second));
  await admin.getByRole('button', { name: s.addVerify }).click();
  await expect(admin.getByTestId('devices').locator('li')).toHaveCount(2);
  await expect(admin.getByTestId('devices')).toContainText('جوال الاحتياط');

  // ── الرموز الاحتياطية: تظهر مرة واحدة ─────────────────────────────────────────
  await admin.getByRole('button', { name: s.generate }).click();
  const codes = admin.getByTestId('recovery-codes').locator('li');
  await expect(codes).toHaveCount(10);
  const recovery = (await codes.first().innerText()).trim();
  expect(recovery).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
  await shoot(admin, 'ar-light-platform-security');
  await admin.getByRole('button', { name: s.saved }).click();
  await expect(admin.getByTestId('recovery-codes')).toHaveCount(0);

  // ── صحة النظام ────────────────────────────────────────────────────────────────
  await admin.goto('/ar/platform/health');
  await expect(
    admin.getByRole('heading', { name: ar.platform.health.title, level: 1 }),
  ).toBeVisible();
  const jobs = admin.getByTestId('health-jobs').locator('li');
  await expect(jobs).toHaveCount(10);
  await shoot(admin, 'ar-light-platform-health');
  await admin.setViewportSize({ width: 390, height: 844 });
  await shoot(admin, 'ar-light-platform-health-mobile');
  await admin.setViewportSize({ width: 1280, height: 900 });

  // ── إذن الإعداد: مفتوح عند الإنشاء، ويقفله المسؤول نهائياً عند التسليم ────────
  const made = execFileSync('docker', [
    'exec',
    'supabase_db_tick',
    'psql',
    '-U',
    'postgres',
    '-tA',
    '-c',
    `begin; select tests.act_as_mfa(public.user_id_for_email('${ADMIN}'), null);
     select public.create_company('شركة التجهيز ${run}', 'offices', '[{"name": "المكتب"}]',
       '{"days": [0, 1], "start": "09:00", "end": "17:00"}'); commit;`,
  ]).toString();
  const companyId = /[0-9a-f-]{36}/.exec(made)![0];
  const su = ar.platform.setup;
  await admin.goto(`/ar/platform/companies/${companyId}`);
  const card = admin.getByTestId('setup-access');
  await expect(card.getByText(su.title, { exact: true })).toBeVisible();
  await expect(card.getByText(/^مفتوح حتى /)).toBeVisible();
  await card.getByRole('button', { name: 'مدّده 30 يوماً' }).click();
  await expect(card.getByText(/^مفتوح حتى /)).toBeVisible();
  await shoot(admin, 'ar-light-platform-setup-access', false);
  await card.getByRole('button', { name: su.close, exact: true }).click();
  const confirm = admin.getByRole('dialog', { name: su.closeTitle });
  await confirm.getByRole('button', { name: su.closeConfirm }).click();
  await expect(card.getByText(/^مُقفل نهائياً منذ /)).toBeVisible();
  await expect(card.getByRole('button')).toHaveCount(0);
  await admin.goto('/ar/platform/log');
  await expect(admin.getByText(ar.platform.log.actions.company_setup_close).first()).toBeVisible();

  // ── جلسة جديدة بلا جوال: رمز احتياطي ثم ربط جهاز جديد ─────────────────────────
  const lost = await newPage(browser);
  await lost.goto('/ar/login');
  await lost.waitForLoadState('networkidle');
  await lost.locator('input[type=email]').fill(ADMIN);
  await lost.locator('input[autocomplete=current-password]').fill(PASSWORD);
  await lost.getByRole('button', { name: ar.login.signIn, exact: true }).click();
  await expect(lost).not.toHaveURL(/\/login/);
  await lost.goto('/ar/platform');
  await expect(lost.getByRole('heading', { name: mfa.challengeTitle })).toBeVisible();
  await lost.getByRole('button', { name: mfa.lostPhone }).click();
  await expect(lost.getByRole('heading', { name: mfa.recoveryTitle })).toBeVisible();
  await lost.getByLabel(mfa.recoveryCode).fill('AAAAA-AAAAA');
  await lost.getByRole('button', { name: mfa.recoveryUse }).click();
  await expect(lost.getByText(mfa.errors.wrongCode, { exact: true })).toBeVisible();
  await shoot(lost, 'ar-light-mfa-recovery');
  await lost.getByLabel(mfa.recoveryCode).fill(recovery.toLowerCase());
  await lost.getByRole('button', { name: mfa.recoveryUse }).click();
  await expect(lost.getByRole('heading', { name: mfa.enrollTitle })).toBeVisible();
  const fresh = (await lost.getByTestId('totp-secret').innerText()).trim();
  await nextWindow();
  await lost.getByLabel(mfa.code).fill(totp(fresh));
  await lost.getByRole('button', { name: mfa.verify }).click();
  await expect(lost.getByRole('heading', { name: ar.platform.nav.overview })).toBeVisible();

  // الرمز المستخدم لا يعمل مرة ثانية، والأجهزة القديمة أُزيلت
  await lost.goto('/ar/platform/security');
  await expect(lost.getByTestId('devices').locator('li')).toHaveCount(1);
  await lost.goto('/ar/platform/log');
  await expect(
    lost.getByText(ar.platform.log.actions.security_recovery_used).first(),
  ).toBeVisible();

  // الإنجليزي بالوضع الداكن
  await lost.evaluate(() =>
    localStorage.setItem(
      'tick:prefs',
      JSON.stringify({ theme: 'dark', highContrast: false, fontScale: 1, urgentSound: true }),
    ),
  );
  await lost.emulateMedia({ colorScheme: 'dark' });
  await lost.goto('/en/platform/health');
  await expect(
    lost.getByRole('heading', { name: en.platform.health.title, level: 1 }),
  ).toBeVisible();
  await shoot(lost, 'en-dark-platform-health');
  await lost.goto('/en/platform/security');
  await expect(
    lost.getByRole('heading', { name: en.platform.security.title, level: 1 }),
  ).toBeVisible();
  await shoot(lost, 'en-dark-platform-security');
});

test('legal pages: public, marked draft, in Arabic and English', async ({ browser }) => {
  const page = await newPage(browser, { width: 390 });
  await page.goto('/ar/privacy');
  await expect(page.getByRole('heading', { name: ar.legal.privacy.title, level: 1 })).toBeVisible();
  await expect(page.getByTestId('legal-draft')).toContainText(ar.legal.draft);
  await shoot(page, 'ar-light-privacy-mobile', false);
  await page.goto('/ar/terms');
  await expect(page.getByRole('heading', { name: ar.legal.terms.title, level: 1 })).toBeVisible();
  await expect(page.getByTestId('legal-draft')).toBeVisible();

  const desk = await newPage(browser, { locale: 'en', dark: true });
  await desk.goto('/en/privacy');
  await expect(desk.getByRole('heading', { name: en.legal.privacy.title, level: 1 })).toBeVisible();
  await expect(desk.getByTestId('legal-draft')).toContainText(en.legal.draft);
  await shoot(desk, 'en-dark-privacy', false);

  // الصفحة الرئيسية والدخول تربطان بالصفحتين
  await desk.goto('/ar');
  await expect(desk.getByRole('link', { name: ar.legal.privacyLink }).first()).toHaveAttribute(
    'href',
    '/ar/privacy',
  );
  await desk.goto('/ar/login');
  await expect(desk.getByTestId('legal-links')).toBeVisible();
});

test('company manager: start guide and chain name in other languages', async ({ browser }) => {
  test.setTimeout(180_000);
  const manager = await enterAs(browser, 'p-owner', true);
  await manager.goto('/ar/console/guide');
  await expect(
    manager.getByRole('heading', { name: ar.console.guide.title, level: 1 }),
  ).toBeVisible();
  await expect(manager.getByTestId('guide-steps').locator('li')).toHaveCount(5);
  await shoot(manager, 'ar-light-console-guide');

  await manager.goto('/ar/console/chains');
  await manager.getByRole('button', { name: ar.console.chains.new }).click();
  const names = manager.getByTestId('chain-names');
  await names.locator('summary').click();
  await expect(names.locator('input')).toHaveCount(4);
  await names
    .getByLabel(ar.console.chains.nameIn.replace('{lang}', 'English'))
    .fill('Receiving to delivery');
  await shoot(manager, 'ar-light-console-chain-names', false);

  const mobile = await enterAs(browser, 'p-owner', true, 390);
  await mobile.goto('/ar/console/guide');
  await expect(mobile.getByTestId('guide-steps')).toBeVisible();
  await shoot(mobile, 'ar-light-console-guide-mobile');
});

test('worker: a comment written offline waits in the outbox, then sends', async ({ browser }) => {
  test.setTimeout(180_000);
  const c = ar.comms.comments;
  const rafiq = await enterAs(browser, 'p-rafiq', false, 390);
  await rafiq.goto('/ar/m/tasks');
  await rafiq
    .getByRole('link', { name: /كبسة لحم — غداء مخيم منى 12/ })
    .filter({ hasNotText: /علّق/ })
    .first()
    .click();
  await rafiq.waitForURL(/\/m\/tasks\/[0-9a-f-]{36}$/);
  const thread = rafiq.locator('section[aria-labelledby="thread-title"]');
  await expect(thread.getByPlaceholder(c.placeholder)).toBeVisible();
  await expect(thread.getByText('الرز ما وصل مخزن المطبخ.')).toBeVisible();

  await rafiq.context().setOffline(true);
  const text = `بدون شبكة ${run}`;
  await thread.getByPlaceholder(c.placeholder).fill(text);
  await thread.getByRole('button', { name: c.send }).click();
  await expect(thread.getByText(c.queued)).toBeVisible();
  await expect(thread.getByTestId('comment-queued')).toContainText(text);
  await shoot(rafiq, 'ar-light-comment-queued');

  await rafiq.context().setOffline(false);
  await expect(thread.getByTestId('comment-queued')).toHaveCount(0, { timeout: 30_000 });
  await expect(thread.getByText(text)).toHaveCount(1);
});
