import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * سهولة الوصول: فحص axe بقواعد WCAG 2.1 AA على الشاشات الأساسية، بالفاتح والداكن.
 * يفشل على المخالفات الجسيمة والحرجة. يحتاج القاعدة المحلية ببيانات العرض.
 */
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

async function enter(page: Page, index: number, console = false) {
  await page.goto('/ar/demo');
  const buttons = page
    .getByRole(console ? 'link' : 'button', { name: console ? 'لوحة التحكم' : 'ادخل من الجوال' })
    .or(
      page.getByRole(console ? 'button' : 'link', {
        name: console ? 'لوحة التحكم' : 'ادخل من الجوال',
      }),
    );
  await buttons.nth(index).click();
  await page.waitForURL(console ? /\/console\// : /\/m\//);
}

async function scan(page: Page, path: string, theme: 'light' | 'dark') {
  await page.goto(path);
  await page.evaluate((th) => document.documentElement.setAttribute('data-theme', th), theme);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(800);
  const res = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return res.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map(
      (v) =>
        `${path} [${theme}] ${v.id} (${v.impact}): ${v.nodes.length}× ${v.nodes[0]?.target.join(' ')} — ${v.nodes[0]?.failureSummary?.split('\n')[1]?.trim() ?? ''}`,
    );
}

test.describe('accessibility (axe, WCAG 2.1 AA)', () => {
  test.describe.configure({ mode: 'serial', timeout: 240_000 });

  test('public pages', async ({ page }) => {
    const found: string[] = [];
    for (const theme of ['light', 'dark'] as const)
      for (const p of [
        '/ar',
        '/en',
        '/ar/login',
        '/ar/signup',
        '/ar/join/ABC23X',
        '/ar/demo',
        '/ar/kiosk',
      ])
        found.push(...(await scan(page, p, theme)));
    console.log(found.join('\n') || 'no serious violations');
    expect(found).toEqual([]);
  });

  test('field screens (worker)', async ({ page }) => {
    await enter(page, 0);
    const found: string[] = [];
    for (const theme of ['light', 'dark'] as const)
      for (const p of [
        '/ar/m/tasks',
        '/ar/m/chat',
        '/ar/m/attendance',
        '/ar/m/shift',
        '/ar/m/announcements',
        '/ar/m/performance',
        '/ar/m/account',
        '/en/m/tasks',
      ])
        found.push(...(await scan(page, p, theme)));
    console.log(found.join('\n') || 'no serious violations');
    expect(found).toEqual([]);
  });

  test('console screens (branch manager)', async ({ page }) => {
    await enter(page, 0, true);
    const found: string[] = [];
    for (const theme of ['light', 'dark'] as const)
      for (const p of [
        '/ar/console/overview',
        '/ar/console/tasks',
        '/ar/console/reports',
        '/ar/console/reports/daily',
        '/ar/console/announcements',
        '/ar/console/attendance',
        '/ar/console/site',
        '/ar/console/field',
        '/ar/tv',
      ])
        found.push(...(await scan(page, p, theme)));
    console.log(found.join('\n') || 'no serious violations');
    expect(found).toEqual([]);
  });
});
