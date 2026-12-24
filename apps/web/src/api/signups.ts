// New accounts can be stopped for a while. Whoever comes then leaves an address.
import { serviceStatusSchema } from '@huellas/shared';
import { z } from 'zod';
import { solveCaptcha } from './captcha';
import { request } from './client';

export async function signupsPaused(signal?: AbortSignal): Promise<boolean> {
  const { data } = await request('/api/v1/status', {
    schema: serviceStatusSchema,
    signal,
    cache: 'no-store',
  });
  return data.signupsPaused;
}

export async function joinWaitlist(email: string): Promise<void> {
  const { payload } = await solveCaptcha();
  await request('/api/v1/signup-waitlist', {
    method: 'POST',
    body: { email, captcha: payload },
    schema: z.unknown(),
  });
}
