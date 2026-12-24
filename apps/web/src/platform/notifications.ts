/*
 * Notifications of this device behind one interface. The browser uses Web Push
 * with its service worker; the Android app replaces it with native ones through
 * `NotificationsProvider`.
 */
import type { PushSubscriptionInput } from '@huellas/shared';
import { API_URL } from '../api/config';

export type NotificationState =
  /** It can be asked for. */
  | 'ask'
  /** This device already gets them. */
  | 'on'
  /** Refused: only the settings of the browser undo it. */
  | 'denied'
  /** An iPhone only notifies a web that is on its home screen. */
  | 'install'
  /** There is nothing to offer here. */
  | 'unsupported';

export interface DeviceNotifications {
  /** Reads how things stand, without asking anything. */
  state: () => Promise<NotificationState>;
  /** Asks and subscribes, after a tap. `null` when it is refused. */
  subscribe: () => Promise<PushSubscriptionInput | null>;
  /** What is already subscribed, to hand it to a new session. */
  current: () => Promise<PushSubscriptionInput | null>;
  unsubscribe: () => Promise<void>;
  /** What to say instead of the words written for a browser. */
  explain?: { denied: string; unsupported: string };
  /** Where a refusal is undone, when the application can take there. */
  settings?: { label: string; open: () => void };
}

const worker = () => `/sw.js?api=${encodeURIComponent(API_URL)}`;

/** There is no feature test for the one browser that needs the web installed first. */
function needsInstall(): boolean {
  const touchMac = navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1;
  if (!/iPhone|iPad|iPod/.test(navigator.userAgent) && !touchMac) return false;
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as { standalone?: boolean }).standalone === true;
  return !standalone;
}

const supported = () =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export function serverKey(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64url.replaceAll('-', '+').replaceAll('_', '/');
  return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
}

function inputOf(subscription: PushSubscription): PushSubscriptionInput | null {
  const { endpoint, keys } = subscription.toJSON();
  if (!endpoint || !keys?.p256dh || !keys.auth) return null;
  return {
    channel: 'WEB_PUSH',
    credential: { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } },
  };
}

async function subscriptionHere(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

/**
 * `key` is the public VAPID key of the API. Without it, and in the packaged app,
 * there is nothing to offer.
 */
export function webNotifications(
  key: string | undefined = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
  packaged = process.env.BUILD_TARGET === 'static',
): DeviceNotifications {
  return {
    async state() {
      if (!key || packaged) return 'unsupported';
      if (needsInstall()) return 'install';
      if (!supported()) return 'unsupported';
      if (Notification.permission === 'denied') return 'denied';
      if (Notification.permission === 'granted' && (await subscriptionHere())) return 'on';
      return 'ask';
    },
    async subscribe() {
      if (!key || (await Notification.requestPermission()) !== 'granted') return null;
      await navigator.serviceWorker.register(worker());
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: serverKey(key),
      });
      return inputOf(subscription);
    },
    async current() {
      if (!key || packaged || !supported() || Notification.permission !== 'granted') return null;
      const subscription = await subscriptionHere();
      return subscription ? inputOf(subscription) : null;
    },
    async unsubscribe() {
      if (supported()) await (await subscriptionHere())?.unsubscribe();
    },
  };
}
