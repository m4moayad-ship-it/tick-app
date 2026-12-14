import withSerwistInit from '@serwist/next';
import { MAP_TILES_ORIGIN } from '@tick/domain';
import { LOCALES } from '@tick/i18n';
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./i18n/request.ts');

const isDev = process.env.NODE_ENV !== 'production';

/**
 * سياسة المحتوى (ASVS V14): كل شيء من الموقع نفسه ومن Supabase فقط،
 * وبلاطات الخريطة المجانية (OpenFreeMap) لصفحات الخريطة.
 * السكربتات المضمّنة مسموحة لأن Next يحقنها في الصفحات الثابتة (بلا nonce)، وeval في التطوير فقط.
 */
function contentSecurityPolicy(): string {
  const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:54321';
  const origin = new URL(supabase).origin;
  const ws = origin.replace(/^http/, 'ws');
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${origin} ${MAP_TILES_ORIGIN}`,
    `media-src 'self' blob: ${origin}`,
    "font-src 'self' data:",
    `connect-src 'self' ${origin} ${ws} ${MAP_TILES_ORIGIN}${isDev ? ' ws://localhost:* http://localhost:*' : ''}`,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "frame-ancestors 'none'",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    ...(isDev ? [] : ['upgrade-insecure-requests']),
  ].join('; ');
}

const securityHeaders = [
  { key: 'Content-Security-Policy', value: contentSecurityPolicy() },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // الكاميرا والموقع لهذا الموقع فقط؛ الميكروفون مقفل (الرسائل الصوتية خارج النطاق).
  {
    key: 'Permissions-Policy',
    value: 'camera=(self), geolocation=(self), microphone=(self), payment=(), usb=()',
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // شارة Next في التطوير تغطي شريط التبويبات وتظهر في لقطات المراجعة
  devIndicators: false,
  reactStrictMode: true,
  transpilePackages: ['@tick/i18n', '@tick/domain'],
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

const isProduction = process.env.NODE_ENV === 'production';

// Serwist يحتاج webpack، فيُفعّل في البناء فقط (next build --webpack)، والتطوير يبقى على Turbopack.
const withSerwist = withSerwistInit({
  swSrc: 'app/sw.ts',
  swDest: 'public/sw.js',
  cacheOnNavigation: true,
  reloadOnOnline: false,
  additionalPrecacheEntries: LOCALES.map((locale) => ({
    url: `/${locale}/offline`,
    revision: process.env.GIT_SHA ?? process.env.WORKERS_CI_COMMIT_SHA ?? 'dev',
  })),
});

export default isProduction ? withSerwist(withNextIntl(nextConfig)) : withNextIntl(nextConfig);
