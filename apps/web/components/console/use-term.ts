'use client';

import type { Locale } from '@tick/i18n';
import { useLocale, useTranslations } from 'next-intl';
import { useSession } from '@/components/session-provider';
import { useCompany } from '@/demo/store';
import { lt, type LocalizedText, type TermKey } from '@/demo/types';

/**
 * طبقة المصطلحات المخصصة: "مهمة" قد تكون "أمر عمل" عند شركة صيانة.
 * المصدر: إعدادات الشركة في قاعدة البيانات، ثم بيانات العرض، ثم المسرد الافتراضي.
 */
export function useTerm() {
  const t = useTranslations('console.terms');
  const locale = useLocale() as Locale;
  const co = useCompany();
  const { session } = useSession();
  const terms =
    (session?.settings?.terms as Partial<Record<TermKey, LocalizedText>> | undefined) ??
    co.settings.terms;
  return (key: TermKey, form: 'singular' | 'plural' = 'singular') => {
    const custom = terms[key];
    if (custom?.ar) return lt(custom, locale) + (form === 'plural' && locale === 'en' ? 's' : '');
    return t(`${key}.${form}`);
  };
}
