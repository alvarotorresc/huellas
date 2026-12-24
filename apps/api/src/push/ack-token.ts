// The proof that travels inside a push. Only the device that got it can say that it
// arrived, which is what stops the email that would follow: so it is made for one
// message, one session and the subscription that session had, and nothing of it is
// stored.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { appKey } from '../rate-limit/index.js';

const key = () => appKey('push-ack');

/** `credential` identifies the subscription: its endpoint or registration. */
export function ackToken(notificationId: string, sessionId: string, credential: string): string {
  const subscription = createHash('sha256').update(credential).digest('base64url');
  const proof = createHmac('sha256', key())
    .update(`${notificationId}|${sessionId}|${subscription}`)
    .digest('base64url');
  return `${sessionId}.${proof}`;
}

/** The session a token names, before anything about it is checked. */
export function sessionOf(token: string): string | null {
  const [sessionId] = token.split('.');
  return /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(sessionId!) ? sessionId! : null;
}

export function isAckToken(
  token: string,
  notificationId: string,
  sessionId: string,
  credential: string,
): boolean {
  const expected = Buffer.from(ackToken(notificationId, sessionId, credential));
  const given = Buffer.from(token);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
