// Notifications of the application, which arrive through Firebase. A build without
// a Firebase project offers none, and the email keeps doing its job.
import type { PushSubscriptionInput } from '@huellas/shared';
import type { DeviceNotifications } from '../platform/notifications';
import { inTime, PERSON } from './answer';
import type { PushPlugin } from './plugins';
import { text } from './text';

const inputOf = (token: string | null): PushSubscriptionInput | null =>
  token ? { channel: 'FCM', credential: { token } } : null;

export function nativeNotifications(push: PushPlugin): DeviceNotifications {
  return {
    state: async () => (await inTime(() => push.status())).state,
    subscribe: async () => inputOf((await inTime(() => push.subscribe(), PERSON)).token),
    current: async () => inputOf((await inTime(() => push.current())).token),
    unsubscribe: () => inTime(() => push.unsubscribe()),
    // The words of a browser do not fit here, and the way out is another one.
    explain: { denied: text('push.denied'), unsupported: text('push.unsupported') },
    settings: { label: text('push.settings'), open: () => void push.openSettings() },
  };
}
