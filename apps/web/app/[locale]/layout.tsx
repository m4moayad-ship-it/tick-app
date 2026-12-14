import { LOCALE_META } from '@tick/i18n';
import type { Metadata, Viewport } from 'next';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { AppUpdater } from '@/components/app-updater';
import { OfflineBanner } from '@/components/offline-banner';
import { routing } from '@/i18n/routing';
import { brandColors } from '@/lib/brand';
import { fontVariables } from '@/lib/fonts';
import { PREFERENCES_BOOT_SCRIPT } from '@/lib/preferences';
import '../globals.css';

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'app' });
  return {
    title: { default: t('name'), template: `%s · ${t('name')}` },
    description: t('tagline'),
    applicationName: t('name'),
    appleWebApp: { capable: true, title: t('name'), statusBarStyle: 'default' },
    formatDetection: { telephone: false },
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: brandColors.lightBg },
    { media: '(prefers-color-scheme: dark)', color: brandColors.darkBg },
  ],
};

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const meta = LOCALE_META[locale];

  return (
    <html lang={locale} dir={meta.dir} className={fontVariables} suppressHydrationWarning>
      <head>
        {/* يطبّق المظهر والتباين وحجم الخط قبل الرسم لتجنب الوميض */}
        <script dangerouslySetInnerHTML={{ __html: PREFERENCES_BOOT_SCRIPT }} />
      </head>
      <body className="bg-bg text-text antialiased">
        <NextIntlClientProvider>
          <OfflineBanner />
          {children}
          <AppUpdater />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
