'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';

/** رابطا الشروط والخصوصية تحت التسجيل والدخول، بلغة الشخص */
export function LegalLinks() {
  const t = useTranslations('signup');
  const cls = 'font-semibold text-primary underline underline-offset-4';
  return (
    <p className="text-center text-caption text-text-tertiary" data-testid="legal-links">
      {t.rich('legal', {
        terms: (c) => (
          <Link href="/terms" className={cls}>
            {c}
          </Link>
        ),
        privacy: (c) => (
          <Link href="/privacy" className={cls}>
            {c}
          </Link>
        ),
      })}
    </p>
  );
}
