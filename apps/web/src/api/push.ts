// Where the API pushes to for this session.
import type { PushSubscriptionInput } from '@levy/shared';
import { z } from 'zod';
import { request } from './client';

const nothing = z.unknown();

export async function savePushSubscription(body: PushSubscriptionInput) {
  await request('/api/v1/me/push-subscription', { method: 'PUT', body, schema: nothing });
}

export async function removePushSubscription() {
  await request('/api/v1/me/push-subscription', { method: 'DELETE', schema: nothing });
}
