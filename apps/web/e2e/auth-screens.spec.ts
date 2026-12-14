import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * لقطات شاشات الدخول بالإيميل للمراجعة.
 * تحتاج Supabase المحلي: حالتا "الرمز" و"كلمة سر جديدة" ترسلان إيميلاً حقيقياً إلى Mailpit
 * لحساب شركة التجربة المحلية (owner@sandbox.test من supabase/seed.sql).
 * التشغيل: pnpm --filter @tick/web exec playwright test e2e/auth-screens.spec.ts
 */
const OUT = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  '..',
  'docs',
  'design',
  'screens',
  'phase-13',
);
const SANDBOX = 'owner@sandbox.test';

async function shoot(page: Page, name: string) {
  await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
  await page.waitForTimeout(500);
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({
    path: join(OUT, `${name}.jpg`),
    type: 'jpeg',
    quality: 72,
    fullPage: true,
  });
}

for (const v of [
  { locale: 'ar', theme: 'light' as const },
  { locale: 'ar', theme: 'dark' as const },
  { locale: 'en', theme: 'light' as const },
]) {
  test.describe(`${v.locale}-${v.theme}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.addInitScript((theme) => {
        try {
          localStorage.setItem(
            'tick:prefs',
            JSON.stringify({ theme, highContrast: false, fontScale: 1, urgentSound: true }),
          );
        } catch {
          // بدون تخزين
        }
      }, v.theme);
      await page.emulateMedia({ colorScheme: v.theme, reducedMotion: 'reduce' });
    });

    test('password and code methods', async ({ page }) => {
      await page.goto(`/${v.locale}/login`);
      await expect(page.locator('input[type=email]')).toBeVisible();
      await shoot(page, `${v.locale}-${v.theme}-login-password`);
      await page.goto(`/${v.locale}/login?method=code`);
      await expect(page.locator('input[type=password]')).toHaveCount(0);
      await shoot(page, `${v.locale}-${v.theme}-login-code-method`);
    });

    test('google account not registered', async ({ page }) => {
      await page.goto(`/${v.locale}/login?error=google_no_account`);
      await expect(page.locator('main [role=alert]')).toBeVisible();
      await shoot(page, `${v.locale}-${v.theme}-login-google-no-account`);
    });

    test('code and reset stages', async ({ page }) => {
      test.skip(v.theme === 'dark' || v.locale !== 'ar', 'one set is enough for the email stages');
      // Supabase يرسل إيميلاً واحداً لكل عنوان كل 60 ثانية ([auth.email] max_frequency)
      test.setTimeout(180_000);
      await page.waitForTimeout(61_000);
      await page.goto(`/${v.locale}/login?method=code`);
      // الضغط قبل اكتمال تحميل React يرسل النموذج إرسالاً عادياً
      await page.waitForLoadState('networkidle');
      await page.locator('input[type=email]').fill(SANDBOX);
      await page.locator('form button[type=submit]').click();
      await expect(page.locator('input[autocomplete=one-time-code]')).toBeVisible();
      await shoot(page, `${v.locale}-${v.theme}-login-code-sent`);

      await page.waitForTimeout(61_000);
      await page.goto(`/${v.locale}/login`);
      // الضغط قبل اكتمال تحميل React يرسل النموذج إرسالاً عادياً
      await page.waitForLoadState('networkidle');
      await page.locator('input[type=email]').fill(SANDBOX);
      await page.locator('form button:not([type=submit]):not([aria-pressed])').first().click();
      await expect(page.locator('input[autocomplete=new-password]')).toBeVisible();
      await shoot(page, `${v.locale}-${v.theme}-login-reset`);
    });
  });
}
