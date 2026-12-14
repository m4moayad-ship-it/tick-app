/**
 * التواصل والتقرير اليومي: مرآة دوال القاعدة في
 * supabase/migrations/20261129100000_comms.sql (task_comment_add، chat_send_voice، الإعلانات،
 * daily_report_due_day، daily_report_compute، my_performance).
 */
import type { WorkHours } from './onboarding.ts';
import { ON_TIME_GRACE_MIN, pct, startedOnTime } from './reports.ts';

// ── التعليقات ───────────────────────────────────────────────────────────────────

/** أسباب التأخير الجاهزة بضغطة (بالترتيب المعروض) */
export const DELAY_REASONS = [
  'materials',
  'equipment',
  'previous_stage',
  'staff',
  'site_not_ready',
  'other',
] as const;
export type DelayReason = (typeof DELAY_REASONS)[number];

export const COMMENT_MAX = 1000;

export type CommentProblem = 'comment_empty' | 'reason_note_required' | 'too_long' | 'task_closed';

/** مرآة تحقق task_comment_add: لا تعليق فارغ، و"أخرى" تحتاج كلمة، ولا سبب تأخير على مهمة مغلقة */
export function commentProblem(c: {
  body?: string | null;
  photo?: boolean;
  delayReason?: DelayReason | null;
  taskStatus?: string;
}): CommentProblem | null {
  const body = c.body?.trim() ?? '';
  if (body.length > COMMENT_MAX) return 'too_long';
  if (!body && !c.photo && !c.delayReason) return 'comment_empty';
  if (c.delayReason === 'other' && !body) return 'reason_note_required';
  if (c.delayReason && (c.taskStatus === 'completed' || c.taskStatus === 'cancelled'))
    return 'task_closed';
  return null;
}

/** نص الإشارة الجاري كتابته بعد آخر @ (لاقتراح الأسماء)، أو null */
export function mentionQuery(text: string): string | null {
  const m = /(?:^|\s)@([^\s@]{0,30})$/u.exec(text);
  return m ? m[1]! : null;
}

/** يستبدل الإشارة الجارية بالاسم المختار */
export function applyMention(text: string, name: string): string {
  return text.replace(/(^|\s)@([^\s@]{0,30})$/u, `$1@${name.replace(/\s+/g, '_')} `);
}

/** الإشارة لمن يرى المهام فقط، بلا تكرار ولا النفس (مرآة تصفية القاعدة) */
export function validMentions(ids: string[], me: string, canSee: (id: string) => boolean) {
  return [...new Set(ids)].filter((id) => id !== me && canSee(id));
}

// ── سجل الأحداث ─────────────────────────────────────────────────────────────────

export type TimelineEntry<E, C> =
  { type: 'event'; at: string; item: E } | { type: 'comment'; at: string; item: C };

/** خط زمني واحد: أحداث المهمة والتعليقات بالترتيب (الأقدم أولاً، والحدث قبل التعليق عند التساوي) */
export function mergeTimeline<E extends { at: string }, C extends { created_at: string }>(
  events: E[],
  comments: C[],
): TimelineEntry<E, C>[] {
  const all: TimelineEntry<E, C>[] = [
    ...events.map((e) => ({ type: 'event' as const, at: e.at, item: e })),
    ...comments.map((c) => ({ type: 'comment' as const, at: c.created_at, item: c })),
  ];
  return all.sort(
    (a, b) =>
      new Date(a.at).getTime() - new Date(b.at).getTime() ||
      (a.type === b.type ? 0 : a.type === 'event' ? -1 : 1),
  );
}

// ── الصوت ───────────────────────────────────────────────────────────────────────

export const VOICE_MAX_SECONDS = 60;
/** Opus أحادي ≈ 180KB للدقيقة */
export const VOICE_BITRATE = 24_000;
export const VOICE_MAX_BYTES = 1_048_576;

/** مدة الرسالة كما تحفظها القاعدة (تقريب للأعلى، 1–60)، أو null إن رُفضت */
export function voiceSeconds(seconds: number): number | null {
  if (!Number.isFinite(seconds) || seconds <= 0 || seconds > VOICE_MAX_SECONDS + 0.5) return null;
  return Math.min(VOICE_MAX_SECONDS, Math.max(1, Math.ceil(seconds)));
}

/** نوع التسجيل المدعوم في المتصفح: Opus في webm/ogg، وإلا mp4 (سفاري) */
export function pickVoiceMime(supported: (mime: string) => boolean): string | null {
  return (
    ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm', 'audio/mp4'].find(
      supported,
    ) ?? null
  );
}

// ── الإعلانات ─────────────────────────────────────────────────────────────────

export const ANNOUNCEMENT_TITLE_MAX = 120;
export const ANNOUNCEMENT_BODY_MAX = 2000;
export const REMIND_EVERY_MS = 3_600_000;

export function announcementValid(title: string, body: string): boolean {
  const t = title.trim();
  const b = body.trim();
  return (
    t.length >= 1 &&
    t.length <= ANNOUNCEMENT_TITLE_MAX &&
    b.length >= 1 &&
    b.length <= ANNOUNCEMENT_BODY_MAX
  );
}

/** "قرأ س من ص" والنسبة */
export function readStats(audience: number, reads: number) {
  const read = Math.min(reads, audience);
  return { total: audience, read, unread: audience - read, pct: pct(read, audience) };
}

/** هل يُسمح بالتذكير الآن؟ (مرة كل ساعة) */
export function canRemind(lastRemindedAt: string | null, now: Date): boolean {
  return !lastRemindedAt || now.getTime() - new Date(lastRemindedAt).getTime() >= REMIND_EVERY_MS;
}

// ── التقرير اليومي ────────────────────────────────────────────────────────────

function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h! * 60 + m!;
}

/**
 * اليوم المستحق تقريره (مرآة app.daily_report_due_day): بعد نهاية الدوام في يوم عمل وخلال 24 ساعة منها؛
 * الدوام الليلي (النهاية قبل البداية) ينتهي في اليوم التالي. التاريخ والوقت بتوقيت الشركة.
 * localNow: "YYYY-MM-DDTHH:MM".
 */
export function dailyReportDue(wh: WorkHours, localNow: string): string | null {
  const [date, time] = localNow.split('T') as [string, string];
  const now = Date.parse(`${date}T00:00:00Z`) + minutesOf(time) * 60_000;
  const end = minutesOf(wh.end);
  const overnight = end <= minutesOf(wh.start);
  for (const back of [0, 1]) {
    const day = Date.parse(`${date}T00:00:00Z`) - back * 86_400_000;
    if (!wh.days.includes(new Date(day).getUTCDay())) continue;
    const due = day + (end + (overnight ? 1440 : 0)) * 60_000;
    if (now >= due && now < due + 86_400_000) return new Date(day).toISOString().slice(0, 10);
  }
  return null;
}

export interface DayTask {
  status: string;
  dueAt: Date;
  startedAt: Date | null;
}

/** أرقام مهام اليوم (مرآة قسم tasks في app.daily_report_compute) */
export function summarizeDay(tasks: DayTask[]) {
  const live = tasks.filter((t) => t.status !== 'cancelled');
  const onTime = live.filter((t) => startedOnTime(t.startedAt, t.dueAt)).length;
  return {
    due: live.length,
    completed: live.filter((t) => t.status === 'completed').length,
    on_time: onTime,
    late: live.filter((t) => t.startedAt && !startedOnTime(t.startedAt, t.dueAt)).length,
    not_started: live.filter(
      (t) => !t.startedAt && ['new', 'checking', 'blocked', 'ready'].includes(t.status),
    ).length,
    blocked: live.filter((t) => t.status === 'blocked').length,
    in_progress: live.filter((t) => ['in_progress', 'pending_approval'].includes(t.status)).length,
    cancelled: tasks.length - live.length,
  };
}

/** نسبة الالتزام: بدأت في وقتها من المستحقة */
export function compliance(s: { due: number; on_time: number }): number | null {
  return pct(s.on_time, s.due);
}

/** عدّ أسباب التأخير، الأكثر أولاً */
export function countReasons(reasons: Array<DelayReason | null | undefined>) {
  const m = new Map<DelayReason, number>();
  for (const r of reasons) if (r) m.set(r, (m.get(r) ?? 0) + 1);
  return [...m.entries()]
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason));
}

// ── بطاقة أدائي ───────────────────────────────────────────────────────────────

export const PERFORMANCE_WINDOWS = [7, 30] as const;

/** أنجزها في وقتها: قبل الموعد + المدة المتوقعة + 5 دقائق سماح (مرآة my_performance) */
export function completedOnTime(t: {
  completedAt: Date | null;
  dueAt: Date;
  expectedMinutes: number;
}): boolean {
  return (
    t.completedAt !== null &&
    t.completedAt.getTime() <= t.dueAt.getTime() + (t.expectedMinutes + ON_TIME_GRACE_MIN) * 60_000
  );
}

/** مستوى البطاقة بلون + أيقونة + نص: ممتاز ≥ 90٪، جيد ≥ 70٪، يحتاج تحسين أقل من ذلك، ولا بيانات */
export function performanceLevel(
  compliancePct: number | null,
): 'great' | 'good' | 'improve' | 'none' {
  if (compliancePct === null) return 'none';
  if (compliancePct >= 90) return 'great';
  if (compliancePct >= 70) return 'good';
  return 'improve';
}
