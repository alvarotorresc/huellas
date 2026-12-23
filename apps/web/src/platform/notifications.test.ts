import { afterEach, describe, expect, it, vi } from 'vitest';
import { serverKey, webNotifications } from './notifications';

// A public key, the one of the example of RFC 8291.
const KEY =
  'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4'; // gitleaks:allow
const JSON_SUBSCRIPTION = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
  keys: { p256dh: KEY, auth: 'BTBZMqHH6r4Tts7J_aSIgg' }, // gitleaks:allow (published in the standard)
};

const userAgent = (value: string) => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(value);

/** A browser that supports Web Push, with what it has already subscribed. */
function browser({ permission = 'default', subscribed = false, asked = 'granted' } = {}) {
  const unsubscribe = vi.fn(() => Promise.resolve(true));
  const subscription = { toJSON: () => JSON_SUBSCRIPTION, unsubscribe };
  const subscribe = vi.fn(() => Promise.resolve(subscription));
  const registration = {
    pushManager: {
      subscribe,
      getSubscription: () => Promise.resolve(subscribed ? subscription : null),
    },
  };
  const register = vi.fn(() => Promise.resolve(registration));
  vi.stubGlobal('PushManager', class {});
  vi.stubGlobal('Notification', {
    permission,
    requestPermission: vi.fn(() => Promise.resolve(asked)),
  });
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      register,
      ready: Promise.resolve(registration),
      getRegistration: () => Promise.resolve(registration),
    },
  });
  return { register, subscribe, unsubscribe };
}

afterEach(() => {
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

describe('notifications of the browser', () => {
  it('should offer nothing without a key or in the packaged app', async () => {
    browser();

    expect(await webNotifications('', false).state()).toBe('unsupported');
    expect(await webNotifications(KEY, true).state()).toBe('unsupported');
  });

  it('should say when the browser cannot do it', async () => {
    expect(await webNotifications(KEY, false).state()).toBe('unsupported');
    expect(await webNotifications(KEY, false).current()).toBeNull();
  });

  it('should ask an iPhone to be on the home screen first', async () => {
    userAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)');
    browser();

    expect(await webNotifications(KEY, false).state()).toBe('install');
  });

  it.each([
    [{ permission: 'denied' }, 'denied'],
    [{ permission: 'granted', subscribed: true }, 'on'],
    [{ permission: 'granted' }, 'ask'],
    [{}, 'ask'],
  ])('should read %o as %s', async (given, state) => {
    browser(given);

    expect(await webNotifications(KEY, false).state()).toBe(state);
  });

  it('should register the worker with the API and subscribe when allowed', async () => {
    const { register, subscribe } = browser();

    const input = await webNotifications(KEY, false).subscribe();

    expect(input).toEqual({ channel: 'WEB_PUSH', credential: JSON_SUBSCRIPTION });
    expect(register).toHaveBeenCalledWith('/sw.js?api=http%3A%2F%2Flocalhost%3A3101');
    expect(subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: serverKey(KEY),
    });
  });

  it('should subscribe nothing when refused', async () => {
    const { register } = browser({ asked: 'denied' });

    expect(await webNotifications(KEY, false).subscribe()).toBeNull();
    expect(register).not.toHaveBeenCalled();
  });

  it('should hand over and drop what is already subscribed', async () => {
    const { unsubscribe } = browser({ permission: 'granted', subscribed: true });
    const device = webNotifications(KEY, false);

    expect(await device.current()).toMatchObject({ channel: 'WEB_PUSH' });
    await device.unsubscribe();
    expect(unsubscribe).toHaveBeenCalled();
  });

  it('should read the public key as bytes', () => {
    expect(serverKey(KEY)).toHaveLength(65);
    expect(serverKey(KEY)[0]).toBe(4);
  });
});
