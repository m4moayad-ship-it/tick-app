/**
 * التحديث الذاتي بعد النشر: نسخة جديدة من عامل الخدمة تحذف ملفات النسخة القديمة من الذاكرة،
 * فتعاد الصفحة مرة واحدة لتأخذ الجديدة — إلا إذا كان الشخص يكتب أو يسجّل صوتاً.
 */
const RELOAD_KEY = 'tick:reloaded-at';
/** لا إعادة تحميل تلقائية ثانية خلال هذه المدة (يمنع الحلقة لو كان الخطأ في النسخة الجديدة نفسها). */
export const RELOAD_GUARD_MS = 30_000;

let editing = false;

/** يُستدعى من مستمعي الإدخال: الشخص بدأ يكتب في نموذج لم يُرسل بعد. */
export function markEditing(value: boolean) {
  editing = value;
}

/** صفحة مشغولة: نموذج قيد الكتابة، أو عنصر معلَّم data-busy (مثل تسجيل الصوت). */
export function pageIsBusy(doc: Document = document): boolean {
  return editing || doc.querySelector('[data-busy]') !== null;
}

/** إعادة تحميل مرة واحدة: false إن أعيدت خلال RELOAD_GUARD_MS (فتُعرض رسالة بدلها). */
export function reloadOnce(
  now = Date.now(),
  store: Pick<Storage, 'getItem' | 'setItem'> = sessionStorage,
  reload: () => void = () => window.location.reload(),
): boolean {
  let last = Number.NEGATIVE_INFINITY;
  try {
    const v = store.getItem(RELOAD_KEY);
    if (v) last = Number(v);
  } catch {
    // التخزين ممنوع (وضع خاص): نعيد التحميل مرة بلا علامة
  }
  if (now - last < RELOAD_GUARD_MS) return false;
  try {
    store.setItem(RELOAD_KEY, String(now));
  } catch {
    // كما سبق
  }
  reload();
  return true;
}
