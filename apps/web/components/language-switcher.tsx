import { LOCALES, LOCALE_META } from '@tick/i18n';
import { Languages } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';

export function LanguageSwitcher() {
  const current = useLocale();
  const t = useTranslations('common');
  return (
    <nav aria-label={t('language')} className="flex flex-wrap items-center gap-2">
      <Languages aria-hidden size={24} className="text-text-secondary" />
      {LOCALES.map((locale) => {
        const meta = LOCALE_META[locale];
        const active = locale === current;
        return (
          <Link
            key={locale}
            href="/"
            locale={locale}
            lang={locale}
            dir={meta.dir}
            aria-current={active ? 'true' : undefined}
            className={
              active
                ? 'inline-flex h-touch-console items-center rounded-full bg-primary px-4 text-label font-semibold text-on-primary'
                : 'inline-flex h-touch-console items-center rounded-full border border-border bg-surface px-4 text-label text-text hover:border-border-input'
            }
          >
            {meta.nativeName}
          </Link>
        );
      })}
    </nav>
  );
}
