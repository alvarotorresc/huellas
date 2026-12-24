import { createChallenge, verifySolution } from 'altcha-lib';
import { deriveKey } from 'altcha-lib/algorithms/sha';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { withCrypto } from '../testing/browser';
import { fakeApi } from '../testing/fake-api';
import { captchaSource, solveCaptcha } from './captcha';

const secret = 'a-secret-that-only-this-test-knows';

const challenge = (expiresAt = new Date(Date.now() + 600_000)) =>
  createChallenge({
    algorithm: 'SHA-256',
    cost: 1,
    counter: 40,
    deriveKey,
    expiresAt,
    hmacSignatureSecret: secret,
  });

beforeEach(() => withCrypto());

describe('solveCaptcha', () => {
  it('should answer what the server library accepts', async () => {
    fakeApi({ 'GET /api/v1/captcha/challenge': { data: await challenge() } });

    const { payload } = await solveCaptcha();
    const sent = JSON.parse(atob(payload)) as Parameters<typeof verifySolution>[0];

    await expect(
      verifySolution({ ...sent, deriveKey, hmacSignatureSecret: secret }),
    ).resolves.toMatchObject({ verified: true });
  });
});

describe('captchaSource', () => {
  const solved = (expiresAt: number) => ({ payload: `p${expiresAt}`, expiresAt });
  const later = () => Date.now() + 600_000;

  it('should use what it prepared, once', async () => {
    const first = later();
    const solve = vi
      .fn()
      .mockResolvedValueOnce(solved(first))
      .mockResolvedValue(solved(first + 1));
    const source = captchaSource(solve);

    source.prepare();
    source.prepare();
    await expect(source.take()).resolves.toBe(`p${first}`);
    await expect(source.take()).resolves.toBe(`p${first + 1}`);
    expect(solve).toHaveBeenCalledTimes(2);
  });

  it('should solve again one that is about to run out', async () => {
    const fresh = later();
    const solve = vi
      .fn()
      .mockResolvedValueOnce(solved(Date.now()))
      .mockResolvedValue(solved(fresh));
    const source = captchaSource(solve);
    source.prepare();

    await expect(source.take()).resolves.toBe(`p${fresh}`);
  });

  it('should try again after a failure', async () => {
    const fresh = later();
    const solve = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(solved(fresh));
    const source = captchaSource(solve);
    source.prepare();

    await expect(source.take()).rejects.toThrow('offline');
    await expect(source.take()).resolves.toBe(`p${fresh}`);
  });
});
