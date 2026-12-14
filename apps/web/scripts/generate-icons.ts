/**
 * يولّد أيقونات التطبيق من شعار تك وألوان الرموز:
 * public/icons/{icon.svg, icon-192.png, icon-512.png, maskable-512.png}
 * app/icon.svg (favicon) و app/apple-icon.png (180).
 * شغّله بعد أي تغيير في الشعار أو ألوان brand: pnpm --filter @tick/web icons
 */
import resolved from '@tick/design-tokens/tokens.json';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { 'brand-bg': bg, 'brand-mark': mark } = resolved.themes.light.semantic;

const MARKS = `
  <circle cx="206" cy="158" r="30" fill="${mark.hex}"/>
  <circle cx="290" cy="158" r="30" fill="${mark.hex}"/>
  <path d="M138 286 L222 370 L378 214" fill="none" stroke="${mark.hex}" stroke-width="56" stroke-linecap="round" stroke-linejoin="round"/>`;

/** الأيقونة العادية: مربع بزوايا دائرية. */
const rounded = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="116" fill="${bg.hex}"/>${MARKS}
</svg>`;

/** القابلة للقص (maskable): خلفية كاملة والرسم داخل منطقة الأمان (70%). */
const maskable = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="${bg.hex}"/>
  <g transform="translate(256 264) scale(0.7) translate(-256 -264)">${MARKS}</g>
</svg>`;

const icons = join(root, 'public', 'icons');
mkdirSync(icons, { recursive: true });

writeFileSync(join(icons, 'icon.svg'), rounded);
writeFileSync(join(root, 'app', 'icon.svg'), rounded);

const png = (svg: string, size: number, out: string) =>
  sharp(Buffer.from(svg)).resize(size, size).png({ compressionLevel: 9 }).toFile(out);

await Promise.all([
  png(rounded, 192, join(icons, 'icon-192.png')),
  png(rounded, 512, join(icons, 'icon-512.png')),
  png(maskable, 512, join(icons, 'maskable-512.png')),
  // آيفون يقص الزوايا بنفسه، فنعطيه المربع الكامل
  png(maskable, 180, join(root, 'app', 'apple-icon.png')),
]);

console.log('icons generated');
