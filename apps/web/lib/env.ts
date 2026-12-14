import { z } from 'zod';

const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;

/**
 * يقرأ متغيرات البيئة العامة ويتحقق منها. يرجع null إذا كانت ناقصة،
 * والمستدعي يقرر كيف يتصرف (مثلاً /api/health يرجع "غير مُعدّ").
 * ملاحظة: Next يستبدل process.env.NEXT_PUBLIC_* حرفياً، فلازم تُكتب بأسمائها.
 */
export function readPublicEnv(): PublicEnv | null {
  const parsed = publicEnvSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });
  return parsed.success ? parsed.data : null;
}
