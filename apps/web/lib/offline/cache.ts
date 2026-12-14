import { localDb } from './db';
import { FIELD_PAGES_CACHE } from './shared';

/**
 * نسخة الجهاز مما قرأه الشخص آخر مرة (مهامه وخطواتها، محادثاته، حضوره)، لتفتح الشاشات بلا اتصال.
 * تُمسح عند تغيّر الشخص أو خروجه، فلا يرى أحد بيانات غيره على جهاز مشترك.
 */
export async function readCache<T>(key: string): Promise<T | undefined> {
  try {
    return (await localDb()?.cache.get(key))?.data as T | undefined;
  } catch {
    return undefined;
  }
}

export async function writeCache(key: string, data: unknown) {
  try {
    await localDb()?.cache.put({ key, data, at: Date.now() });
  } catch {
    // مساحة الجهاز ممتلئة أو تصفح خاص: الشاشة تعمل بالاتصال فقط
  }
}

/** صاحب الجهاز الآن: إن تغيّر نمسح النسخة المحلية (الصندوق الصادر يبقى لصاحبه) */
export async function setDeviceUser(user: string | null) {
  const db = localDb();
  if (!db) return;
  try {
    const prev = (await db.meta.get('user'))?.value ?? null;
    if (prev !== user) await db.cache.clear();
    if (user) await db.meta.put({ key: 'user', value: user });
    else await db.meta.delete('user');
  } catch {
    // لا شيء
  }
}

export async function clearDeviceCache() {
  try {
    await localDb()?.cache.clear();
    await localDb()?.meta.delete('session');
    if (typeof caches !== 'undefined') await caches.delete(FIELD_PAGES_CACHE);
  } catch {
    // لا شيء
  }
}

export async function readSessionCache<T>(): Promise<T | null> {
  try {
    const raw = (await localDb()?.meta.get('session'))?.value;
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export async function writeSessionCache(session: unknown) {
  try {
    await localDb()?.meta.put({ key: 'session', value: JSON.stringify(session) });
  } catch {
    // لا شيء
  }
}
