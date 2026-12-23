import { describe, expect, it } from 'vitest';
import { encrypt } from './web-push.js';
import { isKnownPushService, parsePushConfig } from './push.config.js';

const bytes = (text: string) => Buffer.from(text, 'base64url');

describe('encrypting for a browser', () => {
  // The example of the appendix of RFC 8291.
  it('should produce the message of the standard from its keys', () => {
    const body = encrypt(
      Buffer.from('When I grow up, I want to be a watermelon'),
      {
        p256dh:
          'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
        auth: 'BTBZMqHH6r4Tts7J_aSIgg', // gitleaks:allow (published in the standard)
      },
      {
        salt: bytes('DGv6ra1nlYgDCS1FRnbzlw'),
        privateKey: bytes('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'),
      },
    );

    expect(body.toString('base64url')).toBe(
      'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLoc' +
        'InmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLV' +
        'WGNWQexSgSxsj_Qulcy4a-fN',
    );
  });
});

describe('the configuration of push', () => {
  it.each([
    'https://fcm.googleapis.com/fcm/send/abc',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://web.push.apple.com/abc',
    'https://wns2-par02p.notify.windows.com/w/?token=abc',
  ])('should know %s as a push service', (endpoint) => {
    expect(isKnownPushService(endpoint)).toBe(true);
  });

  it.each([
    'http://fcm.googleapis.com/fcm/send/abc',
    'https://fcm.googleapis.com:8443/fcm/send/abc',
    'https://fcm.googleapis.com.attacker.example/send',
    'https://attackerpush.apple.com.example/send',
    'https://user@fcm.googleapis.com/send',
    'https://127.0.0.1/send',
    'https://[::1]/send',
    'https://169.254.169.254/latest',
    'not an address',
  ])('should not send to %s', (endpoint) => {
    expect(isKnownPushService(endpoint)).toBe(false);
  });

  it('should push nothing without keys', () => {
    const config = parsePushConfig({ VAPID_PUBLIC_KEY: '', FCM_CREDENTIALS_FILE: '' });

    expect(config.webPush).toBeUndefined();
    expect(config.fcm).toBeUndefined();
  });

  it('should ask for both VAPID keys', () => {
    expect(() => parsePushConfig({ VAPID_PUBLIC_KEY: 'A'.repeat(87) })).toThrow(
      'VAPID_PRIVATE_KEY',
    );
  });

  it('should take the VAPID keys, with the site as the contact', () => {
    const { webPush } = parsePushConfig({
      VAPID_PUBLIC_KEY: 'A'.repeat(87),
      VAPID_PRIVATE_KEY: 'B'.repeat(43),
    });

    expect(webPush!.subject).toMatch(/^https:\/\//);
  });
});
