import { appConfig } from '@huellas/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HAPTIC_PATTERNS } from '../platform/feedback';
import { assetLinks } from './assetlinks';
import { nativeFeedback } from './feedback';
import { nativeNotifications } from './notifications';
import { sharePoster } from './poster';
import { installPrint, installShare } from './share';

const shell = () => ({
  vibrate: vi.fn(() => Promise.resolve()),
  print: vi.fn(() => Promise.resolve()),
  capture: vi.fn(() => Promise.resolve({ uri: 'file:///cache/shared/poster.png' })),
  paint: vi.fn(() => Promise.resolve()),
});

afterEach(() => {
  Reflect.deleteProperty(navigator, 'share');
  document.body.innerHTML = '';
});

describe('the vibration of the app', () => {
  it('should follow the patterns of the design, as touch or as news', () => {
    const phone = shell();
    const feedback = nativeFeedback(phone);

    feedback.vibrate('tap');
    feedback.vibrate('held');

    expect(phone.vibrate).toHaveBeenNthCalledWith(1, {
      pattern: HAPTIC_PATTERNS.tap,
      news: false,
    });
    expect(phone.vibrate).toHaveBeenNthCalledWith(2, {
      pattern: HAPTIC_PATTERNS.held,
      news: true,
    });
  });
});

describe('the notifications of the app', () => {
  const push = (token: string | null) => ({
    status: vi.fn(() => Promise.resolve({ state: 'ask' as const })),
    subscribe: vi.fn(() => Promise.resolve({ token })),
    current: vi.fn(() => Promise.resolve({ token })),
    unsubscribe: vi.fn(() => Promise.resolve()),
    openSettings: vi.fn(() => Promise.resolve()),
  });

  it('should hand the API the registration of Firebase', async () => {
    const device = nativeNotifications(push('fid-of-this-phone-0123456789'));
    const subscription = {
      channel: 'FCM',
      credential: { token: 'fid-of-this-phone-0123456789' },
    };

    expect(await device.state()).toBe('ask');
    expect(await device.subscribe()).toEqual(subscription);
    expect(await device.current()).toEqual(subscription);
  });

  it('should hand nothing over when refused, and leave when asked', async () => {
    const phone = push(null);
    const device = nativeNotifications(phone);

    expect(await device.subscribe()).toBeNull();
    await device.unsubscribe();
    device.settings?.open();

    expect(phone.unsubscribe).toHaveBeenCalled();
    expect(phone.openSettings).toHaveBeenCalled();
    expect(device.explain?.denied).toContain(appConfig.displayName);
  });
});

describe('what a WebView lacks', () => {
  it('should share with the sheet of the phone, and tell a closed one as a browser does', async () => {
    const plugin = { share: vi.fn(() => Promise.resolve({})) };
    installShare(plugin);

    await navigator.share({ title: 'Toby', text: 'Se busca', url: 'https://example.org/L-7K2QX' });
    expect(plugin.share).toHaveBeenCalledWith({
      title: 'Toby',
      text: 'Se busca',
      url: 'https://example.org/L-7K2QX',
    });

    plugin.share.mockRejectedValueOnce(new Error('Share canceled'));
    await expect(navigator.share({ url: 'x' })).rejects.toMatchObject({ name: 'AbortError' });
    plugin.share.mockRejectedValueOnce(new Error('No app'));
    await expect(navigator.share({ url: 'x' })).rejects.toThrow('No app');
  });

  it('should leave the sharing of a browser alone', () => {
    const own = vi.fn();
    Object.defineProperty(navigator, 'share', { configurable: true, value: own });
    const plugin = { share: vi.fn() };

    installShare(plugin);
    void navigator.share({ url: 'x' });

    expect(own).toHaveBeenCalled();
    expect(plugin.share).not.toHaveBeenCalled();
  });

  it('should print through the phone', () => {
    const original = window.print.bind(window);
    const phone = shell();
    installPrint(phone);

    window.print();

    expect(phone.print).toHaveBeenCalled();
    window.print = original;
  });
});

describe('the picture of a poster', () => {
  function sheet(height: number) {
    const element = document.createElement('article');
    element.innerHTML = '<img alt="">';
    element.querySelector('img')!.decode = () => Promise.resolve();
    element.scrollIntoView = vi.fn();
    element.getBoundingClientRect = () =>
      ({
        x: 0,
        y: 8,
        width: 390,
        height: element.style.zoom ? window.innerHeight : height,
      }) as DOMRect;
    document.body.append(element);
    return element;
  }

  it('should capture the sheet as it is on screen and share the file', async () => {
    const phone = shell();
    const share = { share: vi.fn(() => Promise.resolve({})) };

    await sharePoster(sheet(500), phone, share);

    expect(phone.capture).toHaveBeenCalledWith({ x: 0, y: 8, width: 390, height: 500 });
    expect(share.share).toHaveBeenCalledWith({ files: ['file:///cache/shared/poster.png'] });
  });

  it('should fit a sheet taller than the screen, and put it back', async () => {
    const element = sheet(window.innerHeight * 2);
    const phone = shell();
    phone.capture.mockImplementation(() => {
      expect(element.style.zoom).toBe('0.5');
      // The header, which stays in sight, is told to let go.
      expect(document.documentElement.dataset.capture).toBe('');
      return Promise.resolve({ uri: 'file:///poster.png' });
    });

    await sharePoster(element, phone, { share: () => Promise.reject(new Error('Share canceled')) });

    expect(element.style.zoom).toBe('');
    expect(document.documentElement.dataset.capture).toBeUndefined();
  });

  it('should say when it cannot be shared, and put the sheet back', async () => {
    const element = sheet(100);
    const phone = shell();

    await expect(
      sharePoster(element, phone, { share: () => Promise.reject(new Error('No app')) }),
    ).rejects.toThrow('No app');
  });
});

describe('the statement that lets Android open the links', () => {
  const fingerprint = Array.from({ length: 32 }, (_, i) => i.toString(16).padStart(2, '0')).join(
    ':',
  );

  it('should name the application and its certificates', () => {
    expect(assetLinks(` ${fingerprint} ,${fingerprint.toUpperCase()}`)).toEqual([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: appConfig.applicationId,
          sha256_cert_fingerprints: [fingerprint.toUpperCase(), fingerprint.toUpperCase()],
        },
      },
    ]);
  });

  it('should say nothing without a certificate', () => {
    expect(assetLinks(undefined)).toBeNull();
    expect(assetLinks('not-a-fingerprint')).toBeNull();
  });
});
