'use client';

import { fitWithin, IMAGE_RULES, type ImagePurpose } from '@tick/domain';

/**
 * ضغط الصور في الجهاز قبل الرفع: تصغير الضلع الأطول حسب الغرض وصيغة webp،
 * فتبقى السعة المجانية (1GB) تكفي، ولا تصل بيانات الموقع الأصلية (EXIF) للخادم.
 * SVG وGIF والفيديو والصوت تمر كما هي، وإن خرج المضغوط أكبر من الأصل يُرفع الأصل.
 */
export async function compressImage(file: Blob, purpose: ImagePurpose): Promise<Blob> {
  if (!/^image\/(jpeg|png|webp|heic|heif|avif)$/.test(file.type)) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const { width, height } = fitWithin(bitmap.width, bitmap.height, IMAGE_RULES[purpose].maxEdge);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const out = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/webp', IMAGE_RULES[purpose].quality),
    );
    return out && out.type === 'image/webp' && out.size < file.size ? out : file;
  } catch {
    return file;
  }
}

/** امتداد الملف من نوعه بعد الضغط (webp غالباً). */
export function extensionOf(blob: Blob, fallback = 'jpg'): string {
  return { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' }[blob.type] ?? fallback;
}

/** لقطة الكاميرا: تصغير اللوحة قبل الختم والترميز. */
export function scaledCanvas(
  source: CanvasImageSource,
  width: number,
  height: number,
  purpose: ImagePurpose,
): HTMLCanvasElement {
  const size = fitWithin(width, height, IMAGE_RULES[purpose].maxEdge);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  canvas.getContext('2d')?.drawImage(source, 0, 0, size.width, size.height);
  return canvas;
}
