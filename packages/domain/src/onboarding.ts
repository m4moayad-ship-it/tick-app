/**
 * التسجيل والانضمام. مرآة قواعد supabase/migrations/20261124100000_onboarding.sql:
 * القاعدة هي الحَكَم، وهذه للواجهة (التحقق قبل الإرسال، وقراءة رمز من رابط أو QR).
 */

/** حروف وأرقام لا تتشابه عند القراءة أو الكتابة: بلا I و L و O و 0 و 1 (31 رمزاً). */
export const INVITE_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const INVITE_CODE_LENGTH = 6;
const CODE_RE = /^[A-HJKMNP-Z2-9]{6}$/;

/** "abc-23x" أو "ABC 23X" → "ABC23X" (نفس app.normalize_code). */
export function normalizeInviteCode(input: string): string {
  return input.replace(/[\s-]/g, '').toUpperCase();
}

export function isInviteCode(input: string): boolean {
  return CODE_RE.test(normalizeInviteCode(input));
}

/**
 * يقرأ رمز الدعوة من أي شكل يصل به: الرمز نفسه، أو رابط /join/CODE (من QR أو رسالة).
 * أي رابط آخر أو نص لا يُقبل، فلا يفتح مسح QR عشوائي صفحة خارجية.
 */
export function inviteCodeFrom(input: string, origin?: string): string | null {
  const raw = input.trim();
  if (isInviteCode(raw)) return normalizeInviteCode(raw);
  // رابط http(s) فقط: الأصل ثم المسار (بلا كائن URL، فالحزمة تعمل خارج المتصفح أيضاً)
  const url = /^(https?:\/\/[^/?#\s]+)(\/[^?#\s]*)?(?:[?#]\S*)?$/i.exec(raw);
  if (!url) return null;
  if (origin && url[1]!.toLowerCase() !== origin.toLowerCase()) return null;
  const m = /^\/(?:(?:ar|en|ur|bn|id)\/)?join\/([^/]+)\/?$/.exec(url[2] ?? '');
  if (!m) return null;
  let code: string;
  try {
    code = decodeURIComponent(m[1]!);
  } catch {
    return null;
  }
  return isInviteCode(code) ? normalizeInviteCode(code) : null;
}

/** يعرض الرمز بمسافة في المنتصف ليسهل نطقه ونسخه: "ABC 23X". */
export function formatInviteCode(code: string): string {
  const c = normalizeInviteCode(code);
  return c.length === INVITE_CODE_LENGTH ? `${c.slice(0, 3)} ${c.slice(3)}` : c;
}

export type InviteKind = 'personal' | 'team';
export interface InviteState {
  kind: InviteKind;
  expires_at: string;
  revoked_at: string | null;
  used_at: string | null;
  uses: number;
  max_uses: number | null;
}
export type InviteStatus = 'active' | 'used' | 'full' | 'expired' | 'revoked';

/** حالة الدعوة في قائمة المدير (نفس شروط app.find_invite). */
export function inviteStatus(inv: InviteState, now: Date = new Date()): InviteStatus {
  if (inv.revoked_at) return 'revoked';
  if (inv.used_at) return 'used';
  if (inv.kind === 'team' && inv.max_uses !== null && inv.uses >= inv.max_uses) return 'full';
  if (new Date(inv.expires_at).getTime() <= now.getTime()) return 'expired';
  return 'active';
}

export const INVITE_LIMITS = {
  personalDays: { min: 1, max: 30, default: 7 },
  teamDays: { min: 1, max: 90, default: 14 },
  teamUses: { min: 1, max: 500, default: 20 },
} as const;

/** رد join_with_code و invite_lookup. */
export type JoinError =
  | 'invalid_code'
  | 'expired'
  | 'email_mismatch'
  | 'already_member'
  | 'already_requested'
  | 'rate_limited'
  | 'profile_required'
  | 'company_full'
  // عضوية موقوفة في الشركة لا تُتجاوز بدعوة جديدة
  | 'suspended';

// ── أوقات الدوام ────────────────────────────────────────────────────────────────
export interface WorkHours {
  /** 0 = الأحد … 6 = السبت */
  days: number[];
  start: string;
  end: string;
}
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** نفس app.work_hours_valid: يوم واحد على الأقل بلا تكرار، ووقتان مختلفان (النهاية قبل البداية = دوام ليلي). */
export function workHoursValid(h: WorkHours): boolean {
  return (
    h.days.length >= 1 &&
    h.days.length <= 7 &&
    new Set(h.days).size === h.days.length &&
    h.days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6) &&
    HHMM.test(h.start) &&
    HHMM.test(h.end) &&
    h.start !== h.end
  );
}

export function isOvernight(h: WorkHours): boolean {
  return h.end < h.start;
}

/** مدة الدوام بالدقائق (تعبر منتصف الليل إن لزم). */
export function shiftMinutes(h: WorkHours): number {
  const m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  return (m(h.end) - m(h.start) + 1440) % 1440;
}

export const DEFAULT_WORK_HOURS: WorkHours = {
  days: [0, 1, 2, 3, 4],
  start: '08:00',
  end: '17:00',
};

// ── نوع النشاط والحزمة المقترحة ────────────────────────────────────────────────
export const BUSINESS_TYPES = [
  'general',
  'offices',
  'software',
  'field',
  'logistics',
  'stations',
  'kitchens',
] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];
export type SiteKind = 'kitchen' | 'camp' | 'station' | 'depot' | 'office' | 'other';
export type PackChoice =
  | 'catering'
  | 'field_ops'
  | 'facilities'
  | 'offices'
  | 'software'
  | 'logistics'
  | 'stations'
  | 'blank';

/**
 * لكل نشاط: حزمته الجاهزة، أو البداية الفارغة للنشاط العام،
 * ونوع الموقع الأول المقترح.
 */
export const BUSINESS_DEFAULTS: Record<BusinessType, { pack: PackChoice; siteKind: SiteKind }> = {
  general: { pack: 'blank', siteKind: 'other' },
  offices: { pack: 'offices', siteKind: 'office' },
  software: { pack: 'software', siteKind: 'office' },
  field: { pack: 'field_ops', siteKind: 'camp' },
  logistics: { pack: 'logistics', siteKind: 'depot' },
  stations: { pack: 'stations', siteKind: 'station' },
  kitchens: { pack: 'catering', siteKind: 'kitchen' },
};

export const COMPANY_RULES = { nameMin: 2, nameMax: 80, sitesMax: 20, perAccount: 3 } as const;

export interface CompanyDraft {
  name: string;
  businessType: BusinessType;
  sites: Array<{ name: string; kind: SiteKind }>;
  hours: WorkHours;
}
export type CompanyProblem = 'name' | 'sites' | 'hours';

/** أول مشكلة في مسودة الشركة قبل الإرسال (نفس فحوص create_company)، أو null. */
export function companyProblem(d: CompanyDraft): CompanyProblem | null {
  const name = d.name.trim();
  if (name.length < COMPANY_RULES.nameMin || name.length > COMPANY_RULES.nameMax) return 'name';
  if (
    d.sites.length < 1 ||
    d.sites.length > COMPANY_RULES.sitesMax ||
    d.sites.some((s) => s.name.trim().length < 1 || s.name.trim().length > 80)
  )
    return 'sites';
  if (!workHoursValid(d.hours)) return 'hours';
  return null;
}

// ── الملف الشخصي ───────────────────────────────────────────────────────────────
/**
 * الجوال بأي رقم دولي بصيغة E.164: "+20 100 123 4567" → "+201001234567".
 * الرقم المحلي بلا مفتاح دولة يُفهم سعودياً ("05…" أو "5…") كما كان قبل هذه المرحلة.
 */
export function normalizePhone(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  let digits = trimmed.replace(/[\s().-]/g, '');
  if (digits.startsWith('00')) digits = `+${digits.slice(2)}`;
  if (!digits.startsWith('+')) {
    const local = digits.replace(/^0/, '');
    if (/^5\d{8}$/.test(local)) return `+966${local}`;
    return null;
  }
  return /^\+[1-9]\d{7,14}$/.test(digits) ? digits : null;
}

export const PROFILE_RULES = { nameMin: 2, nameMax: 80, titleMax: 80, avatarPx: 256 } as const;
export type Gender = 'male' | 'female';

export interface ProfileDraft {
  name: string;
  phone: string;
  jobTitle: string;
  privacy: boolean;
  /** أول مرة فقط تُشترط الموافقة */
  first: boolean;
}
export type ProfileProblem = 'name' | 'phone' | 'title' | 'privacy';

export function profileProblem(d: ProfileDraft): ProfileProblem | null {
  const name = d.name.trim();
  if (name.length < PROFILE_RULES.nameMin || name.length > PROFILE_RULES.nameMax) return 'name';
  if (d.phone.trim() && !normalizePhone(d.phone)) return 'phone';
  if (d.jobTitle.trim().length > PROFILE_RULES.titleMax) return 'title';
  if (d.first && !d.privacy) return 'privacy';
  return null;
}

// ── قائمة أول يوم ──────────────────────────────────────────────────────────────
export interface FirstDay {
  read_note_at: string | null;
  met_supervisor_at: string | null;
  dismissed_at: string | null;
  welcome_note: unknown;
  intro_task: { id: string; code: string; status: string } | null;
}
export type FirstDayItem = 'note' | 'supervisor' | 'intro';

/** البنود الظاهرة وهل اكتملت. بلا تعليمات من المالك لا يظهر بند القراءة، وبلا قالب تعريفي لا يظهر بند المهمة. */
export function firstDayItems(f: FirstDay): Array<{ item: FirstDayItem; done: boolean }> {
  const items: Array<{ item: FirstDayItem; done: boolean }> = [];
  if (f.welcome_note) items.push({ item: 'note', done: Boolean(f.read_note_at) });
  items.push({ item: 'supervisor', done: Boolean(f.met_supervisor_at) });
  if (f.intro_task)
    items.push({
      item: 'intro',
      done: ['pending_approval', 'completed'].includes(f.intro_task.status),
    });
  return items;
}

/** تظهر البطاقة حتى تكتمل البنود أو يخفيها الموظف. */
export function firstDayOpen(f: FirstDay | null): boolean {
  if (!f || f.dismissed_at) return false;
  return firstDayItems(f).some((i) => !i.done);
}
