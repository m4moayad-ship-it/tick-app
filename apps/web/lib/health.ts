import type { PublicEnv } from './env';

export type CheckState = 'ok' | 'unreachable' | 'not_configured';

export interface HealthReport {
  status: 'ok' | 'degraded';
  checks: { database: CheckState };
  time: string;
}

/** يفحص خدمة المصادقة في Supabase (تعتمد على قاعدة البيانات) بمهلة قصيرة. */
export async function checkHealth(
  env: PublicEnv | null,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 2000,
): Promise<HealthReport> {
  const time = new Date().toISOString();
  if (!env) return { status: 'degraded', checks: { database: 'not_configured' }, time };

  try {
    const res = await fetchImpl(new URL('/auth/v1/health', env.NEXT_PUBLIC_SUPABASE_URL), {
      headers: { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY },
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
    });
    const database: CheckState = res.ok ? 'ok' : 'unreachable';
    return { status: database === 'ok' ? 'ok' : 'degraded', checks: { database }, time };
  } catch {
    return { status: 'degraded', checks: { database: 'unreachable' }, time };
  }
}
