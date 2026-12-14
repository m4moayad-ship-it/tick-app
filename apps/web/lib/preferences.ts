'use client';

import { useSyncExternalStore } from 'react';

/**
 * تفضيلات العرض لكل مستخدم (البرومبت §7: حجم الخط، التباين العالي، صوت التنبيه).
 * في المرحلة 2 تُحفظ في المتصفح فقط؛ من المرحلة 3 تُحفظ في جدول تفضيلات المستخدم
 * وهذا الملف يبقى طبقة التطبيق على الصفحة.
 */
export type ThemePref = 'system' | 'light' | 'dark';
export type FontScale = 1 | 1.25 | 1.5 | 2;

export interface Preferences {
  theme: ThemePref;
  highContrast: boolean;
  fontScale: FontScale;
  urgentSound: boolean;
}

export const DEFAULT_PREFERENCES: Preferences = {
  theme: 'system',
  highContrast: false,
  fontScale: 1,
  urgentSound: true,
};

export const PREFS_KEY = 'tick:prefs';

let current: Preferences = DEFAULT_PREFERENCES;
const listeners = new Set<() => void>();

function read(): Preferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return raw
      ? { ...DEFAULT_PREFERENCES, ...(JSON.parse(raw) as Partial<Preferences>) }
      : DEFAULT_PREFERENCES;
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

/** يطبّق التفضيلات على عنصر html (نفس منطق السكربت المبكر في layout). */
export function applyPreferences(prefs: Preferences): void {
  const root = document.documentElement;
  if (prefs.theme === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', prefs.theme);
  if (prefs.highContrast) root.setAttribute('data-contrast', 'high');
  else root.removeAttribute('data-contrast');
  root.setAttribute('data-font-scale', String(prefs.fontScale));
}

export function setPreferences(patch: Partial<Preferences>): void {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(current));
  } catch {
    // التخزين غير متاح (وضع خاص): التفضيل يبقى لهذه الجلسة فقط
  }
  applyPreferences(current);
  listeners.forEach((l) => l());
}

let initialised = false;
function subscribe(listener: () => void) {
  if (!initialised) {
    current = read();
    initialised = true;
  }
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePreferences(): Preferences {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => DEFAULT_PREFERENCES,
  );
}

/** سكربت صغير يعمل قبل الرسم لتجنب وميض الوضع الخاطئ. */
export const PREFERENCES_BOOT_SCRIPT = `(function(){try{var p=JSON.parse(localStorage.getItem('${PREFS_KEY}')||'{}');var r=document.documentElement;if(p.theme==='light'||p.theme==='dark')r.setAttribute('data-theme',p.theme);if(p.highContrast)r.setAttribute('data-contrast','high');if(p.fontScale)r.setAttribute('data-font-scale',String(p.fontScale));}catch(e){}})();`;
