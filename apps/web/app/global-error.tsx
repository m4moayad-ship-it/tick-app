'use client';

import { DEFAULT_LOCALE, isLocale, LOCALE_META, MESSAGES } from '@tick/i18n';
import { NextIntlClientProvider } from 'next-intl';
import { AppErrorView } from '@/components/app-error';
import { fontVariables } from '@/lib/fonts';
import './globals.css';

/** خطأ في الغلاف نفسه: لا مزوّد ترجمة هنا، فاللغة من المسار والنصوص من الحزمة مباشرة. */
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  const first = typeof window === 'undefined' ? '' : window.location.pathname.split('/')[1];
  const locale = first && isLocale(first) ? first : DEFAULT_LOCALE;
  return (
    <html
      lang={locale}
      dir={LOCALE_META[locale].dir}
      className={fontVariables}
      suppressHydrationWarning
    >
      <body className="bg-bg text-text antialiased">
        <NextIntlClientProvider
          locale={locale}
          messages={{ appUpdate: MESSAGES[locale].appUpdate }}
        >
          <AppErrorView reset={reset} />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
