import { describe, expect, it } from 'vitest';
import { checkHealth } from './health';

const env = {
  NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'test-anon-key-1234567890',
};

describe('checkHealth', () => {
  it('reports not_configured without env', async () => {
    const report = await checkHealth(null);
    expect(report.status).toBe('degraded');
    expect(report.checks.database).toBe('not_configured');
  });

  it('reports ok when Supabase answers 200 and sends the anon key', async () => {
    let seen: Request | undefined;
    const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      seen = new Request(input, init);
      return new Response('{}', { status: 200 });
    }) as typeof fetch;
    const report = await checkHealth(env, fakeFetch);
    expect(report).toMatchObject({ status: 'ok', checks: { database: 'ok' } });
    expect(seen?.url).toBe('http://127.0.0.1:54321/auth/v1/health');
    expect(seen?.headers.get('apikey')).toBe(env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  });

  it('reports unreachable on error status or network failure', async () => {
    const down = (async () => new Response('', { status: 503 })) as typeof fetch;
    const broken = (async () => {
      throw new TypeError('fetch failed');
    }) as typeof fetch;
    expect((await checkHealth(env, down)).checks.database).toBe('unreachable');
    expect((await checkHealth(env, broken)).checks.database).toBe('unreachable');
  });
});
