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

/**
 * The proof of a message sent through the notification service, which gives every
 * device of a person the same one.
 */
export function messageAckToken(notificationId: string): string {
  const proof = createHmac('sha256', key()).update(`message|${notificationId}`).digest('base64url');
  return `m.${proof}`;
}

export function isMessageAckToken(token: string, notificationId: string): boolean {
  return equal(token, messageAckToken(notificationId));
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
  return equal(token, ackToken(notificationId, sessionId, credential));
}

function equal(given: string, expected: string): boolean {
  const [one, other] = [Buffer.from(given), Buffer.from(expected)];
  return one.length === other.length && timingSafeEqual(one, other);
}
