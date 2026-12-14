import {
  IBM_Plex_Sans_Arabic,
  Noto_Nastaliq_Urdu,
  Noto_Sans_Bengali,
  Readex_Pro,
} from 'next/font/google';

// تُنزَّل وقت البناء وتُخدم من نفس الموقع (لا طلبات لـ Google وقت التشغيل).
export const plexArabic = IBM_Plex_Sans_Arabic({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-plex-arabic',
  display: 'swap',
});

export const nastaliq = Noto_Nastaliq_Urdu({
  subsets: ['arabic'],
  weight: ['400', '600', '700'],
  variable: '--font-nastaliq',
  display: 'swap',
  preload: false,
});

export const bengali = Noto_Sans_Bengali({
  subsets: ['bengali'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-bengali',
  display: 'swap',
  preload: false,
});

export const readex = Readex_Pro({
  subsets: ['arabic', 'latin'],
  weight: ['600', '700'],
  variable: '--font-readex',
  display: 'swap',
  preload: false,
});

export const fontVariables = [plexArabic, nastaliq, bengali, readex]
  .map((f) => f.variable)
  .join(' ');
