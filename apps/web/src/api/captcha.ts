// The invisible check of whoever writes without an account: the phone does a
// little work and sends the result along. There is nothing to read or to tap.
import { solveChallenge } from 'altcha-lib';
import type { ChallengeParameters } from 'altcha-lib/types';
import { z } from 'zod';
import { ApiError, request } from './client';

const challengeSchema = z.object({
  parameters: z.looseObject({
    algorithm: z.string(),
    nonce: z.string(),
    salt: z.string(),
    cost: z.number(),
    keyLength: z.number(),
    keyPrefix: z.string(),
    expiresAt: z.number(),
  }),
  signature: z.string(),
});

/** The API asks for SHA-256 of the salt followed by the counter, once. */
async function deriveKey(parameters: ChallengeParameters, salt: Uint8Array, password: Uint8Array) {
  const input = new Uint8Array(salt.length + password.length);
  input.set(salt);
  input.set(password, salt.length);
  const hash = await crypto.subtle.digest('SHA-256', input);
  return { derivedKey: new Uint8Array(hash).slice(0, parameters.keyLength) };
}

export interface Captcha {
  payload: string;
  /** Milliseconds since the epoch. */
  expiresAt: number;
}

export async function solveCaptcha(signal?: AbortSignal): Promise<Captcha> {
  const { data: challenge } = await request('/api/v1/captcha/challenge', {
    schema: challengeSchema,
    signal,
    cache: 'no-store',
  });
  const solution = await solveChallenge({ challenge, deriveKey });
  if (!solution) throw new ApiError('CAPTCHA_INVALID');
  const { counter, derivedKey } = solution;
  return {
    payload: btoa(JSON.stringify({ challenge, solution: { counter, derivedKey } })),
    expiresAt: challenge.parameters.expiresAt * 1000,
  };
}

/** A solution is good once and not for long, so it is prepared and then used up. */
export function captchaSource(solve: () => Promise<Captcha> = () => solveCaptcha()) {
  let ready: Promise<Captcha> | null = null;
  const prepare = () => {
    ready ??= solve();
    // A failure is reported when somebody asks for the result.
    ready.catch(() => undefined);
    return ready;
  };
  return {
    /** Starts the work early, so that sending does not wait for it. */
    prepare: () => void prepare(),
    async take(): Promise<string> {
      try {
        let captcha = await prepare();
        if (captcha.expiresAt < Date.now() + 30_000) {
          ready = null;
          captcha = await prepare();
        }
        return captcha.payload;
      } finally {
        ready = null;
      }
    },
  };
}
export type CaptchaSource = ReturnType<typeof captchaSource>;
