import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { fakeApi } from '../testing/fake-api';
import { setOnline } from '../testing/browser';
import { ApiError, request, RETRY_DELAYS_MS } from './client';
import { deviceId } from './device';
import { readStored, removeStored, writeStored } from './storage';

const schema = z.object({ name: z.string() });
const ok = { data: { name: 'Toby' } };

/** Runs a request while time is moved past every retry. */
async function settle<T>(promise: Promise<T>): Promise<T> {
  const outcome = promise.then(
    (value) => ({ value }),
    (error: unknown) => ({ error }),
  );
  for (const delay of RETRY_DELAYS_MS) await vi.advanceTimersByTimeAsync(delay);
  const result = await outcome;
  if ('error' in result) throw result.error;
  return result.value;
}

afterEach(() => {
  setOnline(true);
  localStorage.clear();
});

describe('request', () => {
  it('should answer the data and the pages of a successful response', async () => {
    fakeApi({ 'GET /api/v1/thing': { ...ok, meta: { nextCursor: 'a', hasMore: true } } });

    await expect(request('/api/v1/thing', { schema })).resolves.toEqual({
      data: { name: 'Toby' },
      meta: { nextCursor: 'a', hasMore: true },
    });
  });

  it('should accept an answer without content', async () => {
    fakeApi({ 'DELETE /api/v1/thing': { status: 204 } });

    await expect(
      request('/api/v1/thing', { method: 'DELETE', schema: z.unknown() }),
    ).resolves.toMatchObject({ data: undefined });
  });

  it('should send the device, the keys and the body', async () => {
    const api = fakeApi({ 'POST /api/v1/thing': ok });

    await request('/api/v1/thing', {
      method: 'POST',
      body: { a: 1 },
      idempotencyKey: 'key',
      sightingToken: 'token',
      schema,
    });

    const [call] = api.calls;
    expect(call?.body).toEqual({ a: 1 });
    expect(call?.headers.get('content-type')).toBe('application/json');
    expect(call?.headers.get('idempotency-key')).toBe('key');
    expect(call?.headers.get('x-sighting-token')).toBe('token');
    expect(call?.headers.get('x-device-id')).toBe(deviceId());
  });

  it('should report a refusal by its code and never repeat it', async () => {
    const api = fakeApi({ 'GET /api/v1/thing': { status: 404, error: 'NOT_AVAILABLE' } });

    await expect(request('/api/v1/thing', { schema })).rejects.toMatchObject({
      code: 'NOT_AVAILABLE',
      status: 404,
      uncertain: false,
    });
    expect(api.calls).toHaveLength(1);
  });

  it('should repeat a read that lost the connection', async () => {
    vi.useFakeTimers();
    const api = fakeApi({ 'GET /api/v1/thing': ['network', 'network', ok] });

    await expect(settle(request('/api/v1/thing', { schema }))).resolves.toMatchObject(ok);
    expect(api.calls).toHaveLength(3);
  });

  it('should give up after its retries and say the answer is uncertain', async () => {
    vi.useFakeTimers();
    const api = fakeApi({ 'GET /api/v1/thing': 'network' });

    await expect(settle(request('/api/v1/thing', { schema }))).rejects.toMatchObject({
      code: 'UNREACHABLE',
      uncertain: true,
      offline: true,
    });
    expect(api.calls).toHaveLength(3);
  });

  it('should repeat a write that carries a key, with the same key', async () => {
    vi.useFakeTimers();
    const api = fakeApi({
      'POST /api/v1/thing': [{ status: 409, error: 'REQUEST_IN_PROGRESS' }, ok],
    });

    await settle(request('/api/v1/thing', { method: 'POST', idempotencyKey: 'key', schema }));

    expect(api.calls.map((call) => call.headers.get('idempotency-key'))).toEqual(['key', 'key']);
  });

  it('should send a write without a key once', async () => {
    const api = fakeApi({ 'POST /api/v1/thing': 'network' });

    await expect(request('/api/v1/thing', { method: 'POST', schema })).rejects.toBeInstanceOf(
      ApiError,
    );
    expect(api.calls).toHaveLength(1);
  });

  it('should say there is no connection without trying again', async () => {
    const api = fakeApi({ 'GET /api/v1/thing': 'network' });
    setOnline(false);

    await expect(request('/api/v1/thing', { schema })).rejects.toMatchObject({ code: 'OFFLINE' });
    expect(api.calls).toHaveLength(1);
  });

  it.each([
    ['an unexpected shape', { data: { other: 1 } }, 'BAD_RESPONSE'],
    ['a failing server without a code', { status: 500 }, 'SERVICE_UNAVAILABLE'],
    ['a refusal without a code', { status: 418 }, 'BAD_RESPONSE'],
  ] as const)('should recognise %s', async (_name, reply, code) => {
    vi.useFakeTimers();
    fakeApi({ 'GET /api/v1/thing': reply });

    await expect(settle(request('/api/v1/thing', { schema }))).rejects.toMatchObject({ code });
  });

  it('should recognise an answer that is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('<html>'))),
    );

    await expect(request('/x', { method: 'POST', schema })).rejects.toMatchObject({
      code: 'BAD_RESPONSE',
    });
  });

  it('should give up on a server that never answers', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: URL, init: RequestInit) =>
          new Promise((_resolve, reject) =>
            init.signal?.addEventListener('abort', () => reject(new Error('aborted'))),
          ),
      ),
    );

    await expect(request('/x', { method: 'POST', schema, timeoutMs: 5 })).rejects.toMatchObject({
      code: 'TIMEOUT',
    });
  });

  it('should leave a cancelled request as cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new DOMException('cancelled', 'AbortError'))),
    );

    await expect(request('/x', { schema, signal: controller.signal })).rejects.toThrow('cancelled');
  });
});

describe('storage', () => {
  it('should keep, read and remove under the name of the application', () => {
    expect(writeStored('a', '1')).toBe(true);
    expect(readStored('a')).toBe('1');
    removeStored('a');
    expect(readStored('a')).toBeNull();
  });

  it('should cope with a storage that cannot be used', () => {
    for (const method of ['getItem', 'setItem', 'removeItem'] as const) {
      vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new Error('denied');
      });
    }

    expect(readStored('a')).toBeNull();
    expect(writeStored('a', '1')).toBe(false);
    expect(() => removeStored('a')).not.toThrow();
    expect(deviceId()).toBeUndefined();
  });

  it('should keep the same device identifier', () => {
    expect(deviceId()).toMatch(/^[\w-]{36}$/);
    expect(deviceId()).toBe(deviceId());
  });
});
