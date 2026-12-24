// What a session keeps of its subscription, read back.
import type { DeviceSession, Prisma } from '../generated/prisma/client.js';
import type { WebSubscription } from './web-push.js';

export type Credential =
  | { channel: 'WEB_PUSH'; identity: string; subscription: WebSubscription }
  | { channel: 'FCM'; identity: string };

/** The sessions of a person that can receive a push. */
export function subscribedSessions(userId: string): Prisma.DeviceSessionWhereInput {
  return {
    userId,
    status: 'ACTIVE',
    revokedAt: null,
    expiresAt: { gt: new Date() },
    pushChannel: { not: 'NONE' },
  };
}

export function credentialOf({
  pushChannel,
  pushCredential,
}: Pick<DeviceSession, 'pushChannel' | 'pushCredential'>): Credential | null {
  if (pushChannel === 'NONE' || !pushCredential) return null;
  if (pushChannel === 'WEB_PUSH') {
    const subscription = pushCredential as unknown as WebSubscription;
    return { channel: 'WEB_PUSH', identity: subscription.endpoint, subscription };
  }
  return { channel: 'FCM', identity: (pushCredential as { token: string }).token };
}
