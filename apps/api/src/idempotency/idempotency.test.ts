import { createHash, randomUUID } from 'node:crypto';
import type { Request } from 'express';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createHarness } from '../auth/testing/app.js';
import type { Harness } from '../auth/testing/app.js';
import type { Tx } from '../common/ports/tx.js';
import { IdempotencyService, idempotencyKey } from './idempotency.service.js';

describe('idempotency', { timeout: 30_000 }, () => {
  let harness: Harness;
  let idempotency: IdempotencyService;

  beforeAll(async () => {
    harness = await createHarness();
    idempotency = harness.app.get(IdempotencyService);
  });
  afterAll(async () => {
    await harness.close();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const attempt = (over: { scope?: string; key?: string; body?: unknown } = {}) => ({
    scope: `test:${randomUUID()}`,
    key: randomUUID(),
    body: { a: 1, b: { c: [1, 2], d: null } },
    ...over,
  });
  const creator = () => {
    const made: string[] = [];
    return {
      made,
      create: () => {
        made.push(randomUUID());
        return Promise.resolve(made.at(-1)!);
      },
    };
  };
  const code = (error: unknown) => (error as { code: string }).code;

  it('should create once and give the same resource back', async () => {
    const request = attempt();
    const { made, create } = creator();

    const first = await idempotency.once(request, create);
    // The same body with its keys in another order is the same body.
    const again = await idempotency.once(
      { ...request, body: { b: { d: null, c: [1, 2] }, a: 1 } },
      create,
    );

    expect(first).toEqual({ resourceId: made[0], replayed: false });
    expect(again).toEqual({ resourceId: made[0], replayed: true });
    expect(made).toHaveLength(1);
  });

  it('should give back what was kept along with the resource', async () => {
    const request = attempt();
    await idempotency.once(request, (_tx, keep) => {
      keep({ said: 'once' });
      return Promise.resolve(randomUUID());
    });

    const again = await idempotency.once(request, creator().create);

    expect(again).toMatchObject({ replayed: true, outcome: { said: 'once' } });
  });

  it('should not keep a fingerprint that a copy of the database can guess', async () => {
    // A body holds a phone number: hashed without a key, every number can be tried.
    const request = attempt({ body: { phone: '+34600000000' } });

    await idempotency.once(request, creator().create);

    const { requestHash } = await harness.prisma.idempotencyKey.findUniqueOrThrow({
      where: { scope_key: { scope: request.scope, key: request.key } },
    });
    const unkeyed = createHash('sha256').update(JSON.stringify(request.body)).digest('base64url');
    expect(requestHash).not.toBe(unkeyed);
  });

  it('should refuse the same key with another body', async () => {
    const request = attempt();
    await idempotency.once(request, creator().create);

    await expect(
      idempotency.once({ ...request, body: { a: 2 } }, creator().create).catch(code),
    ).resolves.toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('should keep the keys of each scope apart', async () => {
    const key = randomUUID();

    const mine = await idempotency.once(attempt({ key }), creator().create);
    const theirs = await idempotency.once(attempt({ key }), creator().create);

    expect(theirs.replayed).toBe(false);
    expect(theirs.resourceId).not.toBe(mine.resourceId);
  });

  it('should tell a duplicate that arrives while the first one is running', async () => {
    const request = attempt();
    let release = () => {};
    let started = () => {};
    const running = new Promise<void>((resolve) => (started = resolve));
    const first = idempotency.once(request, async () => {
      started();
      await new Promise<void>((resolve) => (release = resolve));
      return randomUUID();
    });
    await running;

    await expect(idempotency.once(request, creator().create).catch(code)).resolves.toBe(
      'REQUEST_IN_PROGRESS',
    );
    release();
    const { resourceId } = await first;
    expect(await idempotency.once(request, creator().create)).toEqual({
      resourceId,
      replayed: true,
    });
  });

  it('should leave nothing behind when creating fails', async () => {
    const request = attempt();
    const id = randomUUID();
    const failing = async (tx: Tx) => {
      await tx.productEvent.create({ data: { name: id } });
      throw new Error('no');
    };

    await expect(idempotency.once(request, failing)).rejects.toThrow('no');

    expect(await harness.prisma.productEvent.count({ where: { name: id } })).toBe(0);
    expect((await idempotency.once(request, creator().create)).replayed).toBe(false);
  });

  it('should forget a key after a day', async () => {
    const request = attempt();
    const first = await idempotency.once(request, creator().create);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 24 * 60 * 60 * 1000 + 1 });

    const later = await idempotency.once({ ...request, body: { new: true } }, creator().create);

    expect(later.replayed).toBe(false);
    expect(later.resourceId).not.toBe(first.resourceId);
  });

  it('should require a UUID in the header', () => {
    const read = (value?: string) => () =>
      idempotencyKey({ headers: { 'idempotency-key': value } } as unknown as Request);

    expect(read('0190A1B2-1111-4222-8333-444455556666')()).toBe(
      '0190a1b2-1111-4222-8333-444455556666',
    );
    expect(read()).toThrow('IDEMPOTENCY_KEY_REQUIRED');
    expect(read('1')).toThrow('IDEMPOTENCY_KEY_REQUIRED');
  });
});
