/**
 * العمل بلا اتصال: مرآة app.op_now و app.op_offline في القاعدة.
 * وقت الجهاز يُقبل محصوراً بين الآن و48 ساعة مضت، وما سبق الآن بأكثر من دقيقتين يُعد "بلا اتصال".
 */
export const MAX_OFFLINE_HOURS = 48;
export const OFFLINE_AFTER_MS = 2 * 60_000;

/** الوقت الذي تُسجَّل به العملية في الخادم */
export function effectiveOpTime(clientAt: Date | null, now: Date): Date {
  if (!clientAt) return now;
  const floor = now.getTime() - MAX_OFFLINE_HOURS * 3_600_000;
  return new Date(Math.min(now.getTime(), Math.max(clientAt.getTime(), floor)));
}

/** حدثت العملية بلا اتصال؟ (الحضور يُعلَّم للمراجعة) */
export function wasOffline(clientAt: Date | null, now: Date): boolean {
  return effectiveOpTime(clientAt, now).getTime() < now.getTime() - OFFLINE_AFTER_MS;
}

/**
 * UUIDv7: الوقت أولاً فيترتب الصندوق الصادر بالمفاتيح نفسها (RFC 9562).
 * 48 بت للمللي ثانية، ثم الإصدار والمتغيّر، والباقي عشوائي.
 */
export function uuidv7(
  now: number = Date.now(),
  random: (n: number) => Uint8Array = randomBytes,
): string {
  const b = random(16);
  let ms = now;
  for (let i = 5; i >= 0; i--) {
    b[i] = ms % 256;
    ms = Math.floor(ms / 256);
  }
  b[6] = (b[6]! & 0x0f) | 0x70;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function randomBytes(n: number): Uint8Array {
  const out = new Uint8Array(n);
  (
    globalThis as unknown as { crypto: { getRandomValues(a: Uint8Array): Uint8Array } }
  ).crypto.getRandomValues(out);
  return out;
}
