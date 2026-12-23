// How a browser or the Android app asks to be pushed to, and says that a push
// arrived.
import { z } from 'zod';

/** A value in base64url of exactly `length` characters, with or without padding. */
const base64url = (length: number) => z.string().regex(new RegExp(`^[\\w-]{${length}}={0,2}$`));

export const pushSubscriptionSchema = z.discriminatedUnion('channel', [
  z.strictObject({
    channel: z.literal('WEB_PUSH'),
    /** The `endpoint` and `keys` of the browser's `PushSubscription`. */
    credential: z.strictObject({
      // Which hosts are push services is for the server to say.
      endpoint: z.url({ protocol: /^https?$/ }).max(1000),
      keys: z.strictObject({ p256dh: base64url(87), auth: base64url(22) }),
    }),
  }),
  z.strictObject({
    channel: z.literal('FCM'),
    credential: z.strictObject({ token: z.string().regex(/^[\w:-]{20,512}$/) }),
  }),
]);
export type PushSubscriptionInput = z.infer<typeof pushSubscriptionSchema>;

/** Both come inside the push. */
export const pushAckSchema = z.strictObject({
  notificationId: z.uuid(),
  token: z.string().max(200),
});
export type PushAck = z.infer<typeof pushAckSchema>;
