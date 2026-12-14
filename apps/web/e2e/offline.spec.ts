import { expect, test, type Page } from '@playwright/test';

/**
 * بقطع الشبكة: الموظف يعمل بلا اتصال، فتنتظر عملياته في الجهاز بعلامة "بانتظار المزامنة"،
 * ثم تصل وحدها عند عودة الاتصال، مرة واحدة فقط. يحتاج القاعدة المحلية ببيانات العرض (pnpm supabase start).
 * التشغيل: pnpm --filter @tick/web exec playwright test e2e/offline.spec.ts
 */
const WAITING = 'بانتظار المزامنة';

async function enterAsWorker(page: Page) {
  await page.goto('/ar/demo');
  // أول بطاقة "ادخل من الجوال" هي الموظف (محمد رفيق) في شركة العرض الأولى
  await page
    .getByRole('button', { name: 'ادخل من الجوال' })
    .or(page.getByRole('link', { name: 'ادخل من الجوال' }))
    .first()
    .click();
  await page.waitForURL(/\/ar\/m\//);
}

test.describe('offline outbox', () => {
  test.describe.configure({ mode: 'serial' });

  test('a chat message written offline waits, then arrives once', async ({ page, context }) => {
    await enterAsWorker(page);
    await page.goto('/ar/m/chat');
    await page.locator('a[href*="/m/chat/"]').first().click();
    await page.waitForURL(/\/ar\/m\/chat\/[0-9a-f-]{36}/);
    await expect(page.locator('#composer')).toBeVisible();
    // المحادثة محمّلة ومحفوظة في الجهاز قبل قطع الشبكة
    await expect(page.locator('ol[aria-live="polite"]')).toBeVisible();
    await page.waitForTimeout(1000);

    const text = `من النفق ${Date.now()}`;
    await context.setOffline(true);
    await page.locator('#composer').fill(text);
    await page.locator('#composer').press('Enter');
    const bubble = page.locator('li', { hasText: text });
    await expect(bubble).toBeVisible();
    await expect(bubble.getByText(WAITING)).toBeVisible();

    await context.setOffline(false);
    await expect(bubble.getByText(WAITING)).toHaveCount(0, { timeout: 20_000 });
    await page.reload();
    await expect(page.locator('li', { hasText: text })).toHaveCount(1);
  });

  test('attendance recorded offline is sent when the network returns', async ({
    page,
    context,
  }) => {
    await enterAsWorker(page);
    await page.goto('/ar/m/attendance');
    const action = page.getByRole('button', { name: /سجّل الحضور|سجّل الانصراف/ });
    await expect(action).toBeEnabled({ timeout: 15_000 });
    const wasIn = (await action.textContent())?.includes('الانصراف');

    await context.setOffline(true);
    await expect(page.getByText('أنت بلا اتصال')).toBeVisible();
    await action.click();
    await expect(page.getByText(WAITING).first()).toBeVisible();
    // الحالة تنقلب في الجهاز فوراً
    await expect(
      page.getByRole('button', { name: wasIn ? 'سجّل الحضور' : 'سجّل الانصراف' }),
    ).toBeVisible();

    await context.setOffline(false);
    await expect(page.getByText(WAITING)).toHaveCount(0, { timeout: 20_000 });
    await page.reload();
    await expect(
      page.getByRole('button', { name: wasIn ? 'سجّل الحضور' : 'سجّل الانصراف' }),
    ).toBeVisible({ timeout: 15_000 });
  });
});
