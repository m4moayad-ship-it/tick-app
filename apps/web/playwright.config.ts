import { defineConfig } from '@playwright/test';

/**
 * Playwright: مسارات حرجة + لقطات تصميم.
 * اللقطات المرجعية (toHaveScreenshot) تُولّد على Linux في CI فقط لأن الخطوط تختلف بين الأنظمة.
 */
export default defineConfig({
  testDir: './e2e',
  // بداية نظيفة وحتمية لكل تشغيل على القاعدة المحلية
  globalSetup: './e2e/global-setup.ts',
  timeout: 60_000,
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000',
    locale: 'ar-SA',
    timezoneId: 'Asia/Riyadh',
    // الكاميرا والموقع ممنوعة: الواجهة تعرض البدائل
    permissions: [],
  },
  // اختبار الفريق يغيّر عضويات شركة العرض التي تدخلها بقية الاختبارات، فيعمل وحده بعدها (لا تعارض بالتوازي)
  projects: [
    { name: 'main', testIgnore: /team.spec.ts/ },
    { name: 'team', testMatch: /team.spec.ts/, dependencies: ['main'] },
  ],
  webServer: {
    command: 'pnpm dev',
    url: 'http://localhost:3000/ar/login',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
