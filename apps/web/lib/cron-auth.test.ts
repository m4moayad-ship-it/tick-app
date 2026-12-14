import { describe, expect, it } from 'vitest';
import { CRON_HEADER, cronToken, isCronRequest } from './cron-auth';

const req = (headers: Record<string, string> = {}) =>
  new Request('https://tick.internal/api/storage/retention', { method: 'POST', headers });

describe('cron requests', () => {
  it('accepts the token derived from the server key', async () => {
    const token = await cronToken('server-key');
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(await isCronRequest(req({ [CRON_HEADER]: token }), 'server-key')).toBe(true);
  });

  it('rejects a public request, a wrong token and a missing key', async () => {
    const token = await cronToken('server-key');
    expect(await isCronRequest(req(), 'server-key')).toBe(false);
    expect(await isCronRequest(req({ [CRON_HEADER]: token }), 'other-key')).toBe(false);
    expect(await isCronRequest(req({ [CRON_HEADER]: 'server-key' }), 'server-key')).toBe(false);
    expect(await isCronRequest(req({ [CRON_HEADER]: token }), undefined)).toBe(false);
  });
});
