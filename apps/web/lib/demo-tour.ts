/**
 * الجولة الموجّهة للعرض: لكل حزمة سيناريو 5 دقائق ينتقل بين الأدوار والشاشات.
 * الهدف إما مساراً ثابتاً، أو مهمة تُبحث بعنوانها (المعرّفات تتغير مع كل إعادة ضبط).
 */
export type TourTarget =
  | { kind: 'path'; path: string }
  | { kind: 'task'; match: string; suffix?: '' | '/run'; console?: boolean };

export interface TourStep {
  /** demo_person الذي تُعرض الخطوة بعينه */
  as: string;
  target: TourTarget;
}

export type TourPack = 'catering' | 'field_ops';

export const TOURS: Record<TourPack, TourStep[]> = {
  // صنف ناقص عمداً: توقف ← طلب ← صرف ← جاهزية ← تنفيذ ← اعتماد ← اللوحة والعائد
  catering: [
    { as: 'p-rafiq', target: { kind: 'path', path: '/m/tasks' } },
    { as: 'p-rafiq', target: { kind: 'task', match: 'كبسة لحم' } },
    { as: 'p-wh', target: { kind: 'path', path: '/m/requests' } },
    { as: 'p-rafiq', target: { kind: 'task', match: 'كبسة لحم' } },
    { as: 'p-rahim', target: { kind: 'task', match: 'صواني السلطة', suffix: '/run' } },
    { as: 'p-super', target: { kind: 'path', path: '/m/approvals' } },
    { as: 'p-manager', target: { kind: 'path', path: '/console/overview' } },
    { as: 'p-manager', target: { kind: 'path', path: '/console/reports' } },
  ],
  // تصريح منتهٍ ومعدة منتهية المعايرة ← إعادة إسناد وتبديل ← خضراء ← نموذج وتوقيع ← اعتماد
  field_ops: [
    { as: 'f-hasan', target: { kind: 'path', path: '/m/tasks' } },
    { as: 'f-hasan', target: { kind: 'task', match: 'تحضير المنصة 2' } },
    { as: 'f-super', target: { kind: 'task', match: 'تحضير المنصة 2' } },
    { as: 'f-omar', target: { kind: 'task', match: 'السلالم الكهربائية', suffix: '/run' } },
    { as: 'f-super', target: { kind: 'path', path: '/m/approvals' } },
    { as: 'f-manager', target: { kind: 'path', path: '/console/overview' } },
    { as: 'f-manager', target: { kind: 'path', path: '/console/attendance' } },
  ],
};

export const TOUR_KEY = 'tick-tour';
export type TourState = { pack: TourPack; step: number; hidden?: boolean };

export function readTour(): TourState | null {
  try {
    const raw = localStorage.getItem(TOUR_KEY);
    const v = raw ? (JSON.parse(raw) as TourState) : null;
    return v && v.pack in TOURS ? v : null;
  } catch {
    return null;
  }
}

export function writeTour(v: TourState | null) {
  try {
    if (v) localStorage.setItem(TOUR_KEY, JSON.stringify(v));
    else localStorage.removeItem(TOUR_KEY);
    window.dispatchEvent(new Event('tick:tour'));
  } catch {
    // تصفح خاص: الجولة تعمل لهذه الصفحة فقط
  }
}
