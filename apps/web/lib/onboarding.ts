'use client';

import { PROFILE_RULES } from '@tick/domain';
import { useEffect, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';

/**
 * الصورة الشخصية: تُصغّر في الجهاز إلى 256×256 بصيغة webp (عشرات الكيلوبايتات) قبل الرفع،
 * فلا تستهلك السعة المجانية، ولا تصل الصورة الأصلية بما فيها من بيانات الموقع (EXIF) للخادم.
 */
export async function shrinkAvatar(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const px = PROFILE_RULES.avatarPx;
  const canvas = document.createElement('canvas');
  canvas.width = px;
  canvas.height = px;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(
    bitmap,
    (bitmap.width - side) / 2,
    (bitmap.height - side) / 2,
    side,
    side,
    0,
    0,
    px,
    px,
  );
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/webp', 0.82),
  );
  if (!blob || blob.type !== 'image/webp') throw new Error('webp_unsupported');
  return blob;
}

/** يرفع الصورة في مجلد صاحبها ويحذف السابقة؛ يرجع المسار المخزّن في الملف. */
export async function uploadAvatar(
  userId: string,
  file: File,
  previous: string | null,
): Promise<string> {
  const blob = await shrinkAvatar(file);
  const path = `${userId}/avatar-${Date.now()}.webp`;
  const db = supabaseBrowser();
  const { error } = await db.storage
    .from('avatars')
    .upload(path, blob, { contentType: 'image/webp', upsert: false });
  if (error) throw error;
  if (previous && previous !== path) await db.storage.from('avatars').remove([previous]);
  return path;
}

/** رابط موقّع لساعة (المخزن خاص: يراه صاحبه وزملاؤه فقط). */
export function useAvatarUrl(path: string | null | undefined): string | null {
  const [url, setUrl] = useState<{ path: string; url: string } | null>(null);
  useEffect(() => {
    if (!path) return;
    let live = true;
    void supabaseBrowser()
      .storage.from('avatars')
      .createSignedUrl(path, 3600)
      .then(({ data }) => {
        if (live && data) setUrl({ path, url: data.signedUrl });
      });
    return () => {
      live = false;
    };
  }, [path]);
  return path && url?.path === path ? url.url : null;
}

/** بعد إنشاء شركة أو الانضمام: رمز جديد بالشركة النشطة. */
export async function refreshCompanySession(): Promise<boolean> {
  const { error } = await supabaseBrowser().auth.refreshSession();
  return !error;
}
