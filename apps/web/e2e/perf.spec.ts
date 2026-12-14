import { expect, test } from '@playwright/test';

/**
 * الأداء: مقاييس الويب الأساسية على جوال متوسط (معالج أبطأ 4×، شبكة 4G بطيئة)
 * من واجهات الأداء في المتصفح نفسه. شغّله على نسخة الإنتاج: next build && next start -p 3100 ثم
 * E2E_BASE_URL=http://localhost:3100 pnpm exec playwright test e2e/perf.spec.ts
 */
const PAGES = ['/ar', '/en', '/ar/login', '/ar/demo'];
const BUDGET = { lcpMs: 2500, cls: 0.1, tbtMs: 300 };
// كل صفحة تحميل بارد: بلا عامل الخدمة (وإلا خدم الصفحات اللاحقة من نسخته)
test.use({ serviceWorkers: 'block' });

test('core web vitals on a throttled mid-range phone', async ({ page, context }) => {
  // أرقام خادم التطوير لا تعني شيئاً: على نسخة الإنتاج فقط (E2E_BASE_URL)
  test.skip(!process.env.E2E_BASE_URL, 'production build only');
  test.setTimeout(180_000);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.setViewportSize({ width: 412, height: 823 });

  const rows: string[] = [];
  const failures: string[] = [];
  for (const path of PAGES) {
    await cdp.send('Network.clearBrowserCache');
    await page.addInitScript(() => {
      const w = window as unknown as { __lcp: number; __cls: number; __tbt: number };
      w.__lcp = 0;
      w.__cls = 0;
      w.__tbt = 0;
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) w.__lcp = e.startTime;
      }).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver((l) => {
        for (const e of l.getEntries() as Array<
          PerformanceEntry & { value: number; hadRecentInput: boolean }
        >)
          if (!e.hadRecentInput) w.__cls += e.value;
      }).observe({ type: 'layout-shift', buffered: true });
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) w.__tbt += Math.max(0, e.duration - 50);
      }).observe({ type: 'longtask', buffered: true });
    });
    await page.goto(path, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);
    const m = await page.evaluate(() => {
      const w = window as unknown as { __lcp: number; __cls: number; __tbt: number };
      const res = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
      const js = res
        .filter((r) => r.initiatorType === 'script')
        .reduce((n, r) => n + r.transferSize, 0);
      const total = res.reduce((n, r) => n + r.transferSize, 0) + (nav?.transferSize ?? 0);
      return {
        lcp: Math.round(w.__lcp),
        cls: Number(w.__cls.toFixed(3)),
        tbt: Math.round(w.__tbt),
        ttfb: Math.round(nav?.responseStart ?? 0),
        jsKb: Math.round(js / 1024),
        totalKb: Math.round(total / 1024),
      };
    });
    rows.push(
      `${path.padEnd(10)} LCP ${m.lcp}ms  CLS ${m.cls}  TBT ${m.tbt}ms  TTFB ${m.ttfb}ms  JS ${m.jsKb}KB  total ${m.totalKb}KB`,
    );
    if (m.lcp > BUDGET.lcpMs) failures.push(`${path}: LCP ${m.lcp}ms > ${BUDGET.lcpMs}`);
    if (m.cls > BUDGET.cls) failures.push(`${path}: CLS ${m.cls} > ${BUDGET.cls}`);
    if (m.tbt > BUDGET.tbtMs) failures.push(`${path}: TBT ${m.tbt}ms > ${BUDGET.tbtMs}`);
  }
  console.log(rows.join('\n'));
  expect(failures).toEqual([]);
});
