import { TASK_ERRORS } from '@/lib/task-errors';
import { KIOSK_ACTIONS, type KioskAction } from '@/lib/kiosk';
import { supabaseAdmin } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };
const HEX64 = /^[0-9a-f]{64}$/;
const HEX48 = /^[0-9a-f]{48}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const KNOWN = ['kiosk_invalid', 'kiosk_session_expired', ...TASK_ERRORS] as const;

function reply(status: number, body: Record<string, unknown>) {
  return Response.json(body, { status, headers: NO_STORE });
}

/** يحوّل رسالة القاعدة لرمز معروف فقط (لا تفاصيل داخلية للمتصفح). */
function code(message: string): string {
  return KNOWN.find((k) => message.includes(k)) ?? 'failed';
}

/**
 * الجهاز المشترك: المتصفح لا يحمل مفتاح الخدمة أبداً.
 * هذا المسار وحده يستدعي دوال kiosk_* المحصورة بـ service_role، ورمز الجهاز يثبت هويته،
 * وحد المحاولات وقفل الرمز داخل القاعدة نفسها.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > 2048) return reply(413, { error: 'failed' });
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return reply(400, { error: 'failed' });
  }
  const token = typeof body.token === 'string' ? body.token : '';
  if (!HEX64.test(token)) return reply(401, { error: 'kiosk_invalid' });
  const db = supabaseAdmin();
  const call = async (
    fn: 'kiosk_roster' | 'kiosk_open' | 'kiosk_act' | 'kiosk_close',
    args: Record<string, unknown>,
  ) => {
    const { data, error } = await (
      db.rpc as unknown as (
        f: string,
        a: Record<string, unknown>,
      ) => Promise<{ data: unknown; error: { message: string } | null }>
    )(fn, args);
    if (error) {
      const c = code(error.message);
      return reply(
        c === 'kiosk_invalid' || c === 'kiosk_session_expired' ? 401 : c === 'failed' ? 500 : 409,
        { error: c },
      );
    }
    return reply(200, { data });
  };

  switch (body.op) {
    case 'roster':
      return call('kiosk_roster', { p_token: token });
    case 'open': {
      const user = typeof body.user === 'string' && UUID.test(body.user) ? body.user : null;
      const pin = typeof body.pin === 'string' && /^[0-9]{4}$/.test(body.pin) ? body.pin : '';
      if (!user) return reply(400, { error: 'failed' });
      return call('kiosk_open', { p_token: token, p_user: user, p_pin: pin });
    }
    case 'act': {
      const session =
        typeof body.session === 'string' && HEX48.test(body.session) ? body.session : null;
      const action = KIOSK_ACTIONS.includes(body.action as KioskAction)
        ? (body.action as KioskAction)
        : null;
      if (!session) return reply(401, { error: 'kiosk_session_expired' });
      if (!action) return reply(400, { error: 'failed' });
      return call('kiosk_act', { p_token: token, p_session: session, p_action: action });
    }
    case 'close': {
      const session =
        typeof body.session === 'string' && HEX48.test(body.session) ? body.session : '';
      return call('kiosk_close', { p_token: token, p_session: session });
    }
    default:
      return reply(400, { error: 'failed' });
  }
}
