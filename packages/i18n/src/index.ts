import ar from '../messages/ar.json' with { type: 'json' };
import bn from '../messages/bn.json' with { type: 'json' };
import en from '../messages/en.json' with { type: 'json' };
import id from '../messages/id.json' with { type: 'json' };
import ur from '../messages/ur.json' with { type: 'json' };

export const LOCALES = ['ar', 'en', 'ur', 'bn', 'id'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'ar';

/** الخط المناسب لكل لغة (أسماء رموز التصميم في --font-*). */
export type LocaleFont = 'sans' | 'urdu' | 'bengali';

export interface LocaleMeta {
  /** اسم اللغة بلغتها، يظهر في قائمة اختيار اللغة. */
  nativeName: string;
  dir: 'rtl' | 'ltr';
  font: LocaleFont;
  /** وسم BCP 47 لتنسيق الأرقام والتواريخ (أرقام لاتينية افتراضياً). */
  intl: string;
  /** وسم صوت زر "استمع". */
  speech: string;
}

export const LOCALE_META: Record<Locale, LocaleMeta> = {
  ar: { nativeName: 'العربية', dir: 'rtl', font: 'sans', intl: 'ar-SA-u-nu-latn', speech: 'ar-SA' },
  en: { nativeName: 'English', dir: 'ltr', font: 'sans', intl: 'en-GB', speech: 'en-US' },
  ur: { nativeName: 'اردو', dir: 'rtl', font: 'urdu', intl: 'ur-PK-u-nu-latn', speech: 'ur-PK' },
  bn: {
    nativeName: 'বাংলা',
    dir: 'ltr',
    font: 'bengali',
    intl: 'bn-BD-u-nu-latn',
    speech: 'bn-BD',
  },
  id: { nativeName: 'Bahasa Indonesia', dir: 'ltr', font: 'sans', intl: 'id-ID', speech: 'id-ID' },
};

export type Messages = typeof ar;

/**
 * لغات العمالة: كل ما يراه الموظف مترجم بالكامل (WORKER_NAMESPACES، ومفروض باختبار).
 * شاشات المشرف وأمين المستودع والإدارة بالعربي والإنجليزي، وتسقط للإنجليزي في هذه اللغات.
 */
export const WORKER_NAMESPACES = [
  'app',
  'glossary',
  'status',
  'common',
  'offlinePage',
  'errors',
  'nav',
  'sync',
  'priority',
  'time',
  'units',
  'roles',
  'groups',
  'reqState',
  'reasons',
  'tasks',
  'readiness',
  'run',
  'camera',
  'done',
  'chat',
  'attendance',
  'account',
  'permissions',
  'login',
  'join',
  'signup',
  'start',
  'profileSetup',
  'joinStatus',
  'firstDay',
  'assetKinds',
  'assetScan',
  'urgent',
  'push',
  'chain',
  'field',
  'comms',
  'appUpdate',
] as const;

export const WORKER_LOCALES: readonly Locale[] = ['ur', 'bn', 'id'];

type Json = { [k: string]: Json | string };

/** دمج عميق: قيم اللغة تغلب، والناقص يؤخذ من الأساس. */
export function deepMerge<T extends Json>(base: T, override: Json): T {
  const out: Json = { ...base };
  for (const [k, v] of Object.entries(override)) {
    const b = out[k];
    out[k] = typeof v === 'object' && typeof b === 'object' ? deepMerge(b, v) : v;
  }
  return out as T;
}

export const RAW_MESSAGES: Record<Locale, Json> = { ar, en, ur, bn, id };

export const MESSAGES: Record<Locale, Messages> = {
  ar,
  en: en as Messages,
  ur: deepMerge(en as Messages, ur),
  bn: deepMerge(en as Messages, bn),
  id: deepMerge(en as Messages, id),
};

export function isLocale(value: string): value is Locale {
  return (LOCALES as readonly string[]).includes(value);
}
