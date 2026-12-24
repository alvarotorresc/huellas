import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SESSION_READ } from '../api/credentials';
import { vaultSecrets } from './secrets';

function vault(kept: Record<string, string> = {}) {
  return {
    get: vi.fn(({ name }: { name: string }) => Promise.resolve({ value: kept[name] ?? null })),
    set: vi.fn(({ name, value }: { name: string; value: string }) => {
      kept[name] = value;
      return Promise.resolve();
    }),
    remove: vi.fn(({ name }: { name: string }) => {
      delete kept[name];
      return Promise.resolve();
    }),
    kept,
  };
}

describe('the secrets of the session', () => {
  it('should read what the phone keeps before being asked', async () => {
    const secrets = vaultSecrets(vault({ 'session-token': 'abc' }));

    await secrets.ready;

    expect(secrets.read('session-token')).toBe('abc');
    expect(secrets.read('device-key')).toBeNull();
  });

  it('should answer at once and keep in the phone what is written or removed', async () => {
    const phone = vault({ 'device-key': 'old' });
    const secrets = vaultSecrets(phone);
    await secrets.ready;

    secrets.write('session-token', 'new');
    secrets.remove('device-key');

    expect(secrets.read('session-token')).toBe('new');
    await vi.waitFor(() => expect(phone.kept).toEqual({ 'session-token': 'new' }));
  });

  it('should not let a late reading undo a change', async () => {
    const secrets = vaultSecrets(vault({ 'session-token': 'old' }));

    secrets.remove('session-token');
    await secrets.ready;

    expect(secrets.read('session-token')).toBeNull();
  });

  it('should carry on when the phone cannot read or write', async () => {
    const broken = vault();
    broken.get.mockRejectedValue(new Error('no key'));
    broken.set.mockRejectedValue(new Error('full'));
    const secrets = vaultSecrets(broken);

    await secrets.ready;
    secrets.write('session-token', 'abc');

    expect(secrets.read('session-token')).toBe('abc');
  });

  // A session taken for gone is asked to end, which erases it for good.
  it('should count what could not be read as still kept', async () => {
    const phone = vault({ 'session-token': 'abc' });
    phone.get.mockRejectedValue(new Error('KEYSTORE'));
    const secrets = vaultSecrets(phone);

    await secrets.ready;

    expect(secrets.unread?.('session-token')).toBe(true);
    expect(phone.kept).toEqual({ 'session-token': 'abc' });
  });
});

describe('a phone that does not answer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const silence = () => new Promise<{ value: string | null }>(() => undefined);

  it('should not be waited for, and should lose nothing it keeps', async () => {
    const phone = vault({ 'session-token': 'abc' });
    phone.get.mockImplementation(silence);
    const secrets = vaultSecrets(phone);
    const done = vi.fn();
    void secrets.ready?.then(done);

    await vi.advanceTimersByTimeAsync(60_000);

    expect(done).toHaveBeenCalled();
    expect(secrets.read('session-token')).toBeNull();
    expect(secrets.unread?.('session-token')).toBe(true);
    expect(phone.get).toHaveBeenCalledTimes(4);
    expect(phone.remove).not.toHaveBeenCalled();
    expect(phone.kept).toEqual({ 'session-token': 'abc' });
  });

  it('should be asked once more', async () => {
    const phone = vault({ 'session-token': 'abc' });
    phone.get.mockImplementationOnce(silence);
    const secrets = vaultSecrets(phone);

    await vi.advanceTimersByTimeAsync(60_000);
    await secrets.ready;

    expect(secrets.read('session-token')).toBe('abc');
    expect(secrets.unread?.('session-token')).toBe(false);
  });

  it('should still be heard when its answer arrives late', async () => {
    const phone = vault();
    let answer: (kept: { value: string }) => void = () => undefined;
    phone.get.mockImplementationOnce(
      () => new Promise((resolve: typeof answer) => (answer = resolve)),
    );
    phone.get.mockImplementation(silence);
    const secrets = vaultSecrets(phone);
    await vi.advanceTimersByTimeAsync(60_000);
    // The screens already show signed out: they have to hear of it.
    const heard = vi.fn();
    window.addEventListener(SESSION_READ, heard, { once: true });

    answer({ value: 'abc' });
    await vi.advanceTimersByTimeAsync(0);

    expect(heard).toHaveBeenCalled();
    expect(secrets.read('session-token')).toBe('abc');
    expect(secrets.unread?.('session-token')).toBe(false);
  });

  it('should not leave unread what was written since', async () => {
    const phone = vault();
    phone.get.mockImplementation(silence);
    const secrets = vaultSecrets(phone);
    await vi.advanceTimersByTimeAsync(60_000);

    secrets.write('session-token', 'new');

    expect(secrets.unread?.('session-token')).toBe(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(phone.kept).toEqual({ 'session-token': 'new' });
  });
});
