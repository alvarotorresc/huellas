import { describe, expect, it, vi } from 'vitest';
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
});
