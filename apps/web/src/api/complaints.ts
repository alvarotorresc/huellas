// Reporting something that should not be there. No account is needed, and whoever
// reports hears nothing more.
import type { ComplaintInput } from '@huellas/shared';
import { z } from 'zod';
import { solveCaptcha } from './captcha';
import { ApiError, request } from './client';

/** Without a session it costs a proof of work, which the phone does on its own. */
export async function fileComplaint(input: ComplaintInput, key: string, signedIn: boolean) {
  const send = (captcha?: string) =>
    request('/api/v1/complaints', {
      method: 'POST',
      body: { ...input, captcha },
      idempotencyKey: key,
      schema: z.unknown(),
    });
  if (!signedIn) return void (await send((await solveCaptcha()).payload));
  try {
    await send();
  } catch (error) {
    // A session that ended in the meantime.
    if (!(error instanceof ApiError) || error.code !== 'CAPTCHA_REQUIRED') throw error;
    await send((await solveCaptcha()).payload);
  }
}
