/**
 * بصمة الصورة المرئية (dHash 64 بت) لكشف تكرار الصور.
 * الجهاز يصغّر الصورة إلى 9×8 بتدرج رمادي ثم يمرر البكسلات هنا؛ القاعدة تقارن الفرق بالبتات (≤ 6 = مكررة).
 * لا تكشف التعديل المقصود الدقيق، لكنها تمسك إعادة رفع نفس اللقطة أو لقطة الشاشة لها.
 */
export const DHASH_WIDTH = 9;
export const DHASH_HEIGHT = 8;
export const DUPLICATE_BITS = 6;

/** gray: 72 قيمة (صفوف من 9) من 0 إلى 255 */
export function dhash(gray: ArrayLike<number>): string {
  if (gray.length !== DHASH_WIDTH * DHASH_HEIGHT)
    throw new RangeError('dhash needs a 9×8 grayscale image');
  let hex = '';
  for (let y = 0; y < DHASH_HEIGHT; y++) {
    let byte = 0;
    for (let x = 0; x < 8; x++) {
      const left = gray[y * DHASH_WIDTH + x]!;
      const right = gray[y * DHASH_WIDTH + x + 1]!;
      byte = (byte << 1) | (left > right ? 1 : 0);
    }
    hex += byte.toString(16).padStart(2, '0');
  }
  return hex;
}

export function hammingDistance(a: string, b: string): number {
  if (a.length !== 16 || b.length !== 16)
    throw new RangeError('dhash values are 16 hex characters');
  let bits = 0;
  for (let i = 0; i < 16; i += 2) {
    let x = parseInt(a.slice(i, i + 2), 16) ^ parseInt(b.slice(i, i + 2), 16);
    while (x) {
      bits += x & 1;
      x >>= 1;
    }
  }
  return bits;
}

export function isDuplicateHash(a: string, b: string): boolean {
  return hammingDistance(a, b) <= DUPLICATE_BITS;
}
