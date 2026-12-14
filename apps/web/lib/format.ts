'use client';

import { LOCALE_META, type Locale } from '@tick/i18n';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';

const TZ = 'Asia/Riyadh';

/** "الآن" يتحدث كل 30 ثانية حتى تبقى الأوقات النسبية صحيحة. */
export function useNow(intervalMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

/**
 * تنسيقات الواجهة (البرومبت §10.3): أرقام لاتينية، 12 ساعة ص/م بالعربي،
 * الكميات رقم + وحدة دائماً، والهجري ثانوي.
 */
export function useFmt() {
  const locale = useLocale() as Locale;
  const t = useTranslations();
  const intl = LOCALE_META[locale].intl;

  return useMemo(() => {
    const time = new Intl.DateTimeFormat(intl, {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: TZ,
    });
    const dateLong = new Intl.DateTimeFormat(intl, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone: TZ,
    });
    const dateShort = new Intl.DateTimeFormat(intl, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: TZ,
    });
    const hijri = new Intl.DateTimeFormat(`${intl.split('-u-')[0]}-u-ca-islamic-umalqura-nu-latn`, {
      day: 'numeric',
      month: 'long',
      timeZone: TZ,
    });
    const minutesFmt = new Intl.NumberFormat(intl, {
      style: 'unit',
      unit: 'minute',
      unitDisplay: 'long',
    });
    const hoursFmt = new Intl.NumberFormat(intl, {
      style: 'unit',
      unit: 'hour',
      unitDisplay: 'long',
    });
    const daysFmt = new Intl.NumberFormat(intl, {
      style: 'unit',
      unit: 'day',
      unitDisplay: 'long',
    });
    const num = new Intl.NumberFormat(intl, { maximumFractionDigits: 2 });

    // المدة تأتي دائماً بعد "قبل/بعد/متأخرة": المثنى العربي بالياء (دقيقتين لا دقيقتان)
    const arabicDual = (s: string) =>
      intl.startsWith('ar')
        ? s.replace('دقيقتان', 'دقيقتين').replace('ساعتان', 'ساعتين').replace('يومان', 'يومين')
        : s;
    const duration = (minutes: number) => {
      const m = Math.max(0, Math.round(minutes));
      if (m < 60) return arabicDual(minutesFmt.format(m));
      if (m < 60 * 24) {
        const h = Math.floor(m / 60);
        const rest = m % 60;
        return arabicDual(
          rest ? `${hoursFmt.format(h)} ${minutesFmt.format(rest)}` : hoursFmt.format(h),
        );
      }
      return arabicDual(daysFmt.format(Math.round(m / 1440)));
    };

    return {
      time: (iso: string) => time.format(new Date(iso)),
      dateLong: (iso: string) => dateLong.format(new Date(iso)),
      date: (iso: string) => dateShort.format(new Date(iso)),
      hijri: (iso: string) => hijri.format(new Date(iso)),
      number: (n: number) => num.format(n),
      duration,
      /** "بعد 15 دقيقة" أو "متأخرة 10 دقائق" (البرومبت §10.3). */
      due: (iso: string, now: Date) => {
        const diff = (new Date(iso).getTime() - now.getTime()) / 60_000;
        return diff >= 0
          ? { late: false, text: t('time.in', { duration: duration(diff) }) }
          : { late: true, text: t('time.lateBy', { duration: duration(-diff) }) };
      },
      ago: (iso: string, now: Date) => {
        const diff = (now.getTime() - new Date(iso).getTime()) / 60_000;
        return diff < 1 ? t('time.justNow') : t('time.ago', { duration: duration(diff) });
      },
      qty: (n: number, unit: string) =>
        t('units.withQty', { qty: num.format(n), unit: t(`units.${unit}` as 'units.kg') }),
    };
  }, [intl, t]);
}
