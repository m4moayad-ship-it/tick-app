import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { localDb, resetLocalDbForTests, type OutboxOp } from './db';
import { flushOutbox, type SendResult, type Transport } from './flush';

const ME = 'user-a';

async function add(op: Partial<OutboxOp> & { key: string }, blobs: string[] = []) {
  const db = localDb()!;
  for (const id of blobs)
    await db.blobs.add({
      id,
      bucket: 'task-photos',
      path: `co/t/${id}.webp`,
      blob: new Blob(['x']),
      contentType: 'image/webp',
    });
  await db.outbox.add({
    user: ME,
    op: 'task_complete_step',
    args: {},
    clientAt: new Date().toISOString(),
    blobs,
    scope: { kind: 'task', id: 't' },
    status: 'pending',
    attempts: 0,
    createdAt: Date.now(),
    ...op,
  });
}

/** ناقل وهمي: يسجل الترتيب ويرد بما نحدده لكل مفتاح */
function fake(replies: Record<string, SendResult> = {}, uploads: Record<string, SendResult> = {}) {
  const calls: string[] = [];
  const t: Transport = {
    upload: async (b) => {
      calls.push(`blob:${b.id}`);
      return uploads[b.id] ?? { kind: 'ok' };
    },
    apply: async (op) => {
      calls.push(`op:${op.key}`);
      return replies[op.key] ?? { kind: 'ok' };
    },
  };
  return { t, calls };
}

beforeEach(async () => {
  resetLocalDbForTests();
  await localDb()!.delete();
  resetLocalDbForTests();
});
afterEach(() => resetLocalDbForTests());

describe('outbox flush', () => {
  it('sends in order, uploads photos first, and removes what was sent', async () => {
    await add({ key: 'k1', op: 'task_register_photo' }, ['p1']);
    await add({ key: 'k2' });
    const { t, calls } = fake();
    const r = await flushOutbox(ME, t);
    expect(calls).toEqual(['blob:p1', 'op:k1', 'op:k2']);
    expect(r).toMatchObject({ sent: 2, rejected: 0, stopped: null });
    expect(await localDb()!.outbox.count()).toBe(0);
    expect(await localDb()!.blobs.count()).toBe(0);
  });

  it('stops at a network failure and keeps everything for later', async () => {
    await add({ key: 'k1' });
    await add({ key: 'k2' });
    const { t, calls } = fake({ k1: { kind: 'retry' } });
    const r = await flushOutbox(ME, t);
    expect(calls).toEqual(['op:k1']);
    expect(r.stopped).toBe('network');
    const left = await localDb()!.outbox.orderBy('id').toArray();
    expect(left.map((o) => [o.key, o.status, o.attempts])).toEqual([
      ['k1', 'pending', 1],
      ['k2', 'pending', 0],
    ]);
  });

  it('keeps a rejected operation with its reason and carries on', async () => {
    await add({ key: 'k1' });
    await add({ key: 'k2' });
    const { t } = fake({ k1: { kind: 'rejected', code: 'task_flagged' } });
    const r = await flushOutbox(ME, t);
    expect(r).toMatchObject({ sent: 1, rejected: 1 });
    const left = await localDb()!.outbox.toArray();
    expect(left).toHaveLength(1);
    expect(left[0]).toMatchObject({ key: 'k1', status: 'rejected', error: 'task_flagged' });
  });

  it('rejects the operation when its photo is refused, without calling the server for it', async () => {
    await add({ key: 'k1' }, ['p1']);
    const { t, calls } = fake({}, { p1: { kind: 'rejected', code: 'not_allowed' } });
    await flushOutbox(ME, t);
    expect(calls).toEqual(['blob:p1']);
    expect((await localDb()!.outbox.toArray())[0]).toMatchObject({
      status: 'rejected',
      error: 'not_allowed',
    });
  });

  it("never sends someone else's operations", async () => {
    await add({ key: 'mine' });
    await add({ key: 'theirs', user: 'user-b' });
    const { t, calls } = fake();
    await flushOutbox(ME, t);
    expect(calls).toEqual(['op:mine']);
    expect((await localDb()!.outbox.toArray()).map((o) => o.key)).toEqual(['theirs']);
  });

  it('skips rejected operations until they are retried', async () => {
    await add({ key: 'k1', status: 'rejected', error: 'failed' });
    const { t, calls } = fake();
    expect((await flushOutbox(ME, t)).sent).toBe(0);
    expect(calls).toEqual([]);
  });

  it('stops when the session belongs to nobody', async () => {
    await add({ key: 'k1' });
    const { t } = fake({ k1: { kind: 'auth' } });
    expect((await flushOutbox(ME, t)).stopped).toBe('auth');
    expect(await localDb()!.outbox.count()).toBe(1);
  });
});
