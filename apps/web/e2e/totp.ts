import { createHmac } from 'node:crypto';

/** رمز TOTP (RFC 6238: SHA-1، 6 أرقام، 30 ثانية) من مفتاح Base32، كما يحسبه تطبيق المصادقة. */
export function totp(secret: string, at = Date.now()): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const ch of secret.replace(/=+$/, '').toUpperCase())
    bits += alphabet.indexOf(ch).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const h = createHmac('sha1', key).update(counter).digest();
  const o = h[h.length - 1]! & 0xf;
  const n = (h.readUInt32BE(o) & 0x7fffffff) % 1_000_000;
  return String(n).padStart(6, '0');
}

/** ينتظر بداية نافذة 30 ثانية جديدة، فلا يُعاد استخدام رمز سبق التحقق به. */
export async function nextWindow() {
  const left = 30_000 - (Date.now() % 30_000);
  await new Promise((r) => setTimeout(r, left + 500));
}
