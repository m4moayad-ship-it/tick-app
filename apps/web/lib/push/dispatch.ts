import 'server-only';
import { LOCALES, MESSAGES, type Locale } from '@tick/i18n';
import { createTranslator } from 'next-intl';
import { supabaseAdmin } from '@/lib/supabase/server';
import { sendPush, type VapidKeys } from './web-push';

type Localized = Record<string, string> | null | undefined;
type Claimed = {
  id: number;
  user_id: string;
  kind: string;
  data: Record<string, unknown>;
  url: string;
  tag: string | null;
  urgent: boolean;
  locale: string;
  subscriptions: Array<{ id: string; endpoint: string; p256dh: string; auth: string }>;
};

export function vapidKeys(): VapidKeys | null {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject: process.env.VAPID_SUBJECT || 'https://tick.invalid' };
}

/** نص الإشعار بلغة المستلم (لا نصوص في القاعدة) */
function format(row: Claimed): { title: string; body: string } {
  const locale: Locale = (LOCALES as readonly string[]).includes(row.locale)
    ? (row.locale as Locale)
    : 'ar';
  const t = createTranslator({ locale, messages: MESSAGES[locale], namespace: 'push' });
  const lt = (v: unknown) => {
    const x = v as Localized;
    return (x && (x[locale] || x.ar)) || '';
  };
  const d = row.data;
  switch (row.kind) {
    case 'message':
    case 'mention':
      return {
        title: t(row.kind === 'mention' ? 'mentionTitle' : 'messageTitle', { name: lt(d.name) }),
        body: d.voice
          ? t('voice', { s: Number(d.voice) })
          : d.photo
            ? t('photo')
            : String(d.body ?? ''),
      };
    case 'escalation':
      return {
        title: t('escalationTitle', { level: Number(d.level ?? 1) }),
        body: t('escalationBody', {
          code: String(d.code ?? ''),
          title: lt(d.title),
          reason: String(d.reason ?? 'overdue'),
          minutes: Number(d.after_minutes ?? 0),
        }),
      };
    case 'precheck':
      return {
        title: t('precheckTitle'),
        body: t('precheckBody', {
          tasks: Number(d.tasks ?? 0),
          blocked: Number(d.blocked ?? 0),
          short: Number(d.short_items ?? 0),
        }),
      };
    case 'nobody_on_shift':
      return { title: t('nobodyTitle'), body: `${String(d.code ?? '')} ${lt(d.title)}`.trim() };
    case 'schedule_failed':
      return { title: t('scheduleFailedTitle'), body: lt(d.title) };
    case 'attendance_review':
      return { title: t('attendanceReviewTitle'), body: lt(d.name) };
    case 'attendance_request':
      return { title: t('attendanceRequestTitle'), body: lt(d.name) };
    case 'attendance_decided':
      return {
        title: t('attendanceDecidedTitle', { approved: String(Boolean(d.approved)) }),
        body: '',
      };
    case 'absent':
      return { title: t('absentTitle'), body: `${lt(d.name)} · ${lt(d.shift)}` };
    case 'task_rejected':
      return { title: t('rejectedTitle'), body: `${String(d.code ?? '')} ${lt(d.title)}`.trim() };
    // التشغيل الميداني
    case 'break_over':
      return {
        title: t('breakOverTitle', { self: String(Boolean(d.self)) }),
        body: d.self ? '' : lt(d.name),
      };
    case 'point_empty':
      return { title: t('pointEmptyTitle'), body: lt(d.name) };
    case 'cover_request':
      return { title: t('coverRequestTitle'), body: `${lt(d.from)} · ${lt(d.point)}` };
    case 'cover_answered':
      return {
        title: t('coverAnsweredTitle', { accepted: String(Boolean(d.accepted)) }),
        body: `${lt(d.name)} · ${lt(d.point)}`,
      };
    case 'handover':
      return { title: t('handoverTitle'), body: `${lt(d.from)} · ${lt(d.point)}` };
    case 'field_request':
      return { title: t('fieldRequestTitle'), body: lt(d.name) };
    case 'field_request_decided':
      return {
        title: t('fieldRequestDecidedTitle', { approved: String(Boolean(d.approved)) }),
        body: '',
      };
    case 'swap_request':
      return { title: t('swapRequestTitle'), body: lt(d.name) };
    case 'return_confirm':
      return { title: t('returnConfirmTitle'), body: lt(d.name) };
    case 'return_decided':
      return {
        title: t('returnDecidedTitle', { accepted: String(Boolean(d.accepted)) }),
        body: lt(d.by),
      };
    // التواصل
    case 'task_comment':
      return {
        title: t('taskCommentTitle', { name: lt(d.name), code: String(d.code ?? '') }),
        body: d.photo && !d.body ? t('photo') : String(d.body ?? ''),
      };
    case 'task_delay':
      return {
        title: t('taskDelayTitle', { code: String(d.code ?? '') }),
        body: `${lt(d.name)} · ${lt(d.title)}`,
      };
    case 'announcement':
      return {
        title: t('announcementTitle', { urgent: String(Boolean(d.urgent)) }),
        body: String(d.title ?? ''),
      };
    case 'daily_report':
      return {
        title: t('dailyReportTitle'),
        body: t('dailyReportBody', {
          completed: Number(d.completed ?? 0),
          due: Number(d.due ?? 0),
          on_time: Number(d.on_time ?? 0),
        }),
      };
    default:
      return { title: t('genericTitle'), body: '' };
  }
}

/** يرسل ما في الصندوق الصادر (كل دقيقة من مؤقت Cloudflare، وفوراً بعد إرسال رسالة) */
export async function dispatchPushes(
  limit = 100,
): Promise<{ sent: number; failed: number; gone: number; skipped?: string }> {
  const keys = vapidKeys();
  if (!keys) return { sent: 0, failed: 0, gone: 0, skipped: 'not_configured' };
  const admin = supabaseAdmin();
  const { data, error } = await (
    admin.rpc as unknown as (
      f: string,
      a: object,
    ) => Promise<{ data: Claimed[] | null; error: { message: string } | null }>
  )('push_claim', { p_limit: limit });
  if (error || !data?.length) return { sent: 0, failed: 0, gone: 0 };

  const sent: number[] = [];
  const failed: Array<{ id: number; error: string }> = [];
  const gone: string[] = [];
  await Promise.all(
    data.map(async (row) => {
      const text = format(row);
      const payload = {
        ...text,
        url: row.url,
        tag: row.tag,
        urgent: row.urgent,
        kind: row.kind,
        data: { conversation: row.data.conversation ?? null, message: row.data.message ?? null },
      };
      const results = await Promise.all(
        row.subscriptions.map(async (s) => ({
          s,
          r: await sendPush(s, payload, keys, { urgent: row.urgent, topic: row.tag ?? undefined }),
        })),
      );
      for (const { s, r } of results) if (!r.ok && r.gone) gone.push(s.id);
      if (results.some(({ r }) => r.ok)) sent.push(row.id);
      else
        failed.push({
          id: row.id,
          error:
            results.map(({ r }) => (r.ok ? '' : `${r.status} ${r.error}`)).join('; ') ||
            'no_subscription',
        });
    }),
  );
  await (admin.rpc as unknown as (f: string, a: object) => Promise<unknown>)('push_done', {
    p_sent: sent,
    p_failed: failed,
    p_gone: gone,
  });
  return { sent: sent.length, failed: failed.length, gone: gone.length };
}
