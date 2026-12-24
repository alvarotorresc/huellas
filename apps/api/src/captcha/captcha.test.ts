import { solveChallenge } from 'altcha-lib';
import type { Challenge } from 'altcha-lib';
import { deriveKey } from 'altcha-lib/algorithms/sha';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createHarness } from '../auth/testing/app.js';
import type { Harness } from '../auth/testing/app.js';
import { CaptchaService } from './captcha.service.js';

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64');

describe('captcha', { timeout: 30_000 }, () => {
  let harness: Harness;
  let captcha: CaptchaService;

  beforeAll(async () => {
    harness = await createHarness();
    captcha = harness.app.get(CaptchaService);
  });
  afterAll(async () => {
    await harness.close();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const solve = async (challenge: Challenge) => ({
    challenge,
    solution: (await solveChallenge({ challenge, deriveKey }))!,
  });
  const codeOf = async (value: unknown) =>
    captcha.assert(value).then(
      () => 'OK',
      (error: { code: string }) => error.code,
    );

  it('should publish a challenge that expires', async () => {
    const response = await harness.client().get('/api/v1/captcha/challenge').expect(200);

    const { data } = response.body as { data: Challenge };
    expect(data.parameters).toMatchObject({ algorithm: 'SHA-256' });
    expect(data.parameters.expiresAt).toBeGreaterThan(Date.now() / 1000);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(await codeOf(encode(await solve(data)))).toBe('OK');
  });

  it('should accept each solution once, even when sent twice at once', async () => {
    const answer = encode(await solve(await captcha.challenge()));

    const codes = await Promise.all([codeOf(answer), codeOf(answer)]);

    expect(codes.sort()).toEqual(['CAPTCHA_INVALID', 'OK']);
    expect(await codeOf(answer)).toBe('CAPTCHA_INVALID');
  });

  it.each([undefined, null, ''])('should ask for one when given %j', async (value) => {
    expect(await codeOf(value)).toBe('CAPTCHA_REQUIRED');
  });

  it.each([42, 'not base64 json', encode({}), encode(null), 'a'.repeat(5000)])(
    'should refuse %j',
    async (value) => {
      expect(await codeOf(value)).toBe('CAPTCHA_INVALID');
    },
  );

  it('should refuse a wrong solution and an altered challenge', async () => {
    const { challenge, solution } = await solve(await captcha.challenge());
    const { parameters } = challenge;

    for (const forged of [
      { challenge, solution: { ...solution, counter: solution.counter + 1 } },
      { challenge, solution: { ...solution, derivedKey: '0'.repeat(64) } },
      {
        challenge: { ...challenge, parameters: { ...parameters, keyPrefix: '00' } },
        solution,
      },
      {
        challenge: {
          ...challenge,
          parameters: { ...parameters, expiresAt: parameters.expiresAt! + 3600 },
        },
        solution,
      },
      { challenge: { ...challenge, signature: '0'.repeat(64) }, solution },
    ]) {
      expect(await codeOf(encode(forged))).toBe('CAPTCHA_INVALID');
    }
    // None of those attempts spends the real one.
    expect(await codeOf(encode({ challenge, solution }))).toBe('OK');
  });

  it('should refuse a solution that arrives too late', async () => {
    const answer = encode(await solve(await captcha.challenge()));
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 62_000 });

    expect(await codeOf(answer)).toBe('CAPTCHA_INVALID');
  });
});
