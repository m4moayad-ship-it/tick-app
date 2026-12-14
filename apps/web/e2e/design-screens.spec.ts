import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * لقطات الشاشات للمراجعة (البرومبت §10.13): كل شاشة بالعربي فاتح وداكن،
 * والشاشات الأساسية بالإنجليزي والأردو والتباين العالي والخط 200%.
 * الوقت مثبت حتى تكون اللقطات قابلة للتكرار.
 * التشغيل: pnpm --filter @tick/web screens
 */
const OUT = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  '..',
  'docs',
  'design',
  'screens',
  'phase-2',
);
const FIXED_NOW = new Date('2026-11-12T07:05:00Z'); // 10:05 ص بتوقيت مكة

type Viewer = 'p-rafiq' | 'p-super' | 'p-wh' | 'p-manager';
interface Screen {
  name: string;
  path: string;
  as: Viewer;
  key?: boolean;
}

const FIELD: Screen[] = [
  { name: 'm01-login', path: '/login', as: 'p-rafiq', key: true },
  { name: 'm02-permissions', path: '/welcome', as: 'p-rafiq' },
  { name: 'm03-demo-enter-as', path: '/demo', as: 'p-rafiq' },
  { name: 'm04-my-tasks', path: '/m/tasks', as: 'p-rafiq', key: true },
  { name: 'm05-readiness-blocked', path: '/m/tasks/task-kabsa', as: 'p-rafiq', key: true },
  { name: 'm06-step-runner', path: '/m/tasks/task-salad/run', as: 'p-rahim' as Viewer, key: true },
  { name: 'm07-done', path: '/m/tasks/task-salad/done', as: 'p-rafiq' },
  { name: 'm08-team', path: '/m/team', as: 'p-super' },
  { name: 'm09-approvals', path: '/m/approvals', as: 'p-super', key: true },
  { name: 'm10-requests', path: '/m/requests', as: 'p-wh', key: true },
  { name: 'm11-inventory', path: '/m/inventory', as: 'p-wh' },
  { name: 'm12-receive', path: '/m/inventory/receive', as: 'p-wh' },
  { name: 'm13-chats', path: '/m/chat', as: 'p-rafiq' },
  { name: 'm14-chat-thread', path: '/m/chat/c-task-kabsa', as: 'p-rafiq' },
  { name: 'm15-attendance', path: '/m/attendance', as: 'p-rafiq' },
  { name: 'm16-account', path: '/m/account', as: 'p-rafiq' },
  { name: 'm17-manager-overview', path: '/m/overview', as: 'p-manager' },
];

const CONSOLE: Screen[] = [
  { name: 'w01-overview', path: '/console/overview', as: 'p-manager', key: true },
  { name: 'w02-tasks', path: '/console/tasks', as: 'p-manager', key: true },
  { name: 'w03-task-panel', path: '/console/tasks?task=task-kabsa', as: 'p-manager' },
  { name: 'w04-templates', path: '/console/templates', as: 'p-manager' },
  {
    name: 'w05-template-builder',
    path: '/console/templates/tpl-kabsa',
    as: 'p-manager',
    key: true,
  },
  { name: 'w06-schedules', path: '/console/schedules', as: 'p-manager' },
  { name: 'w07-inventory', path: '/console/inventory', as: 'p-manager' },
  { name: 'w08-assets', path: '/console/assets', as: 'p-manager' },
  { name: 'w09-people', path: '/console/people', as: 'p-manager' },
  { name: 'w10-attendance', path: '/console/attendance', as: 'p-manager' },
  { name: 'w11-site-settings', path: '/console/site', as: 'p-manager' },
  { name: 'w12-reports', path: '/console/reports', as: 'p-manager' },
  { name: 'w13-audit', path: '/console/audit', as: 'p-manager' },
  { name: 'w14-company', path: '/console/company', as: 'p-manager' },
  { name: 'w15-packs', path: '/console/packs', as: 'p-manager' },
];

interface Variant {
  id: string;
  locale: string;
  theme: 'light' | 'dark';
  highContrast?: boolean;
  fontScale?: number;
  keyOnly?: boolean;
  fieldOnly?: boolean;
}

const VARIANTS: Variant[] = [
  { id: 'ar-light', locale: 'ar', theme: 'light' },
  { id: 'ar-dark', locale: 'ar', theme: 'dark' },
  { id: 'en-light', locale: 'en', theme: 'light', keyOnly: true },
  { id: 'ur-light', locale: 'ur', theme: 'light', keyOnly: true, fieldOnly: true },
  { id: 'ar-contrast', locale: 'ar', theme: 'light', highContrast: true, keyOnly: true },
  { id: 'ar-font200', locale: 'ar', theme: 'light', fontScale: 2, keyOnly: true, fieldOnly: true },
];

async function prepare(page: Page, v: Variant, as: string) {
  await page.clock.setFixedTime(FIXED_NOW);
  await page.addInitScript(
    ({ prefs }) => {
      try {
        localStorage.setItem('tick:prefs', JSON.stringify(prefs));
        localStorage.setItem('tick:tip:readiness', '1');
      } catch {
        // بدون تخزين
      }
    },
    {
      prefs: {
        theme: v.theme,
        highContrast: Boolean(v.highContrast),
        fontScale: v.fontScale ?? 1,
        urgentSound: true,
      },
    },
  );
  await page.emulateMedia({ colorScheme: v.theme, reducedMotion: 'reduce' });
  // نحمّل صفحة العرض مرة لتجهيز المخزن واختيار الدور
  await page.goto(`/${v.locale}/demo`);
  await page.waitForFunction(() => 'window' in globalThis && '__tick' in window);
  await page.evaluate(
    (id) =>
      (window as unknown as { __tick: { setViewer: (x: string) => void } }).__tick.setViewer(id),
    as,
  );
}

for (const v of VARIANTS) {
  test.describe(v.id, () => {
    const screens = [
      ...FIELD.map((s) => ({ ...s, field: true })),
      ...(v.fieldOnly ? [] : CONSOLE.map((s) => ({ ...s, field: false }))),
    ].filter((s) => !v.keyOnly || s.key);
    for (const s of screens) {
      test(s.name, async ({ page }) => {
        await page.setViewportSize(
          s.field ? { width: 390, height: 844 } : { width: 1440, height: 900 },
        );
        await prepare(page, v, s.as);
        // الشاشات المحمية تحتاج جلسة حقيقية: ندخل بحساب العرض من بطاقته
        if (/^\/(m|console)(\/|$)/.test(s.path)) {
          await page.locator(`[data-person="${s.as}"] button`).first().click();
          await page.waitForURL(/\/(m|console)\//);
        }
        await page.goto(`/${v.locale}${s.path}`);
        // الجلسة الحقيقية تبقي الشبكة نشطة (تجديد الرمز ونبض الجهاز)، فلا ننتظر سكون الشبكة
        await page.waitForLoadState('load');
        await expect(page.locator('main, [role=dialog]').first()).toBeVisible();
        // في لقطة الصفحة الكاملة تظهر الأشرطة الثابتة في منتصف الصورة؛ نجعلها عادية للقطة فقط
        // وشارة أدوات التطوير في Next لا تظهر في اللقطة
        await page.addStyleTag({
          content: '.sticky{position:static!important} nextjs-portal{display:none!important}',
        });
        await page.waitForTimeout(1500);
        const dir = join(OUT, v.id);
        mkdirSync(dir, { recursive: true });
        await page.screenshot({
          path: join(dir, `${s.name}.jpg`),
          type: 'jpeg',
          quality: 72,
          fullPage: true,
        });
      });
    }
  });
}
