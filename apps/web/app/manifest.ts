import { MESSAGES } from '@tick/i18n';
import type { MetadataRoute } from 'next';
import { brandColors } from '@/lib/brand';

export default function manifest(): MetadataRoute.Manifest {
  const ar = MESSAGES.ar.app;
  return {
    id: '/',
    name: `${ar.name} — ${MESSAGES.en.app.name}`,
    short_name: ar.name,
    description: ar.tagline,
    lang: 'ar',
    dir: 'rtl',
    start_url: '/ar',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: brandColors.primary,
    theme_color: brandColors.lightBg,
    categories: ['business', 'productivity'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: '/icons/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
    ],
  };
}
