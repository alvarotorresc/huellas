const TIMEOUT_MS = 5000;

/** A push service did not take a message. Says nothing about the device or the text. */
export class PushError extends Error {
  constructor(status: number | string) {
    super(`The push service answered ${status}`);
    this.name = 'PushError';
  }
}

/**
 * Addresses come from outside, so redirects are refused: a subscription could
 * otherwise point the server somewhere else.
 */
export async function post(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, {
      ...init,
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    // The original error names the address, which is a secret of the subscription.
    throw new PushError('nothing');
  }
}
