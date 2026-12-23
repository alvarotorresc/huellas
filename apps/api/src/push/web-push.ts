// The Web Push protocol: the message is encrypted for one browser (RFC 8291) and
// the server proves who it is to the push service (RFC 8292, "VAPID").
import { createCipheriv, createECDH, hkdfSync, randomBytes } from 'node:crypto';
import { importJWK, SignJWT } from 'jose';
import { PushError, post } from './http.js';
import type { Delivery, Outgoing } from './outgoing.js';

export interface VapidKeys {
  /** The uncompressed P-256 point, base64url, which browsers subscribe with. */
  publicKey: string;
  privateKey: string;
  /** How the push service reaches whoever runs this server: a `mailto:` or a URL. */
  subject: string;
}

/** What a browser gives when it subscribes. */
export interface WebSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** Fixed values of one encryption, which tests replace to reproduce a known result. */
export interface Ephemeral {
  salt: Buffer;
  privateKey: Buffer;
}

const RECORD_SIZE = 4096;
const TOKEN_HOURS = 12;

const derive = (secret: Buffer, salt: Buffer, info: Buffer | string, length: number) =>
  Buffer.from(hkdfSync('sha256', secret, salt, info, length));

/** The `aes128gcm` body of a message that only this subscription can read. */
export function encrypt(
  plaintext: Buffer,
  { p256dh, auth }: Pick<WebSubscription, 'p256dh' | 'auth'>,
  ephemeral?: Ephemeral,
): Buffer {
  const salt = ephemeral?.salt ?? randomBytes(16);
  const server = createECDH('prime256v1');
  if (ephemeral) server.setPrivateKey(ephemeral.privateKey);
  else server.generateKeys();
  const serverKey = server.getPublicKey();
  const browserKey = Buffer.from(p256dh, 'base64url');

  const info = Buffer.concat([Buffer.from('WebPush: info\0'), browserKey, serverKey]);
  const secret = server.computeSecret(browserKey);
  const keyMaterial = derive(secret, Buffer.from(auth, 'base64url'), info, 32);
  const key = derive(keyMaterial, salt, 'Content-Encoding: aes128gcm\0', 16);
  const nonce = derive(keyMaterial, salt, 'Content-Encoding: nonce\0', 12);

  // The whole message is one record, which ends with the delimiter of the last one.
  const cipher = createCipheriv('aes-128-gcm', key, nonce);
  const sealed = Buffer.concat([
    cipher.update(Buffer.concat([plaintext, Buffer.from([2])])),
    cipher.final(),
    cipher.getAuthTag(),
  ]);

  const header = Buffer.alloc(21);
  salt.copy(header);
  header.writeUInt32BE(RECORD_SIZE, 16);
  header.writeUInt8(serverKey.length, 20);
  return Buffer.concat([header, serverKey, sealed]);
}

export async function vapidAuthorization(
  endpoint: string,
  { publicKey, privateKey, subject }: VapidKeys,
): Promise<string> {
  const point = Buffer.from(publicKey, 'base64url');
  const key = await importJWK(
    {
      kty: 'EC',
      crv: 'P-256',
      x: point.subarray(1, 33).toString('base64url'),
      y: point.subarray(33).toString('base64url'),
      d: privateKey,
    },
    'ES256',
  );
  const token = await new SignJWT()
    .setProtectedHeader({ typ: 'JWT', alg: 'ES256' })
    .setAudience(new URL(endpoint).origin)
    .setSubject(subject)
    .setExpirationTime(`${TOKEN_HOURS}h`)
    .sign(key);
  return `vapid t=${token}, k=${publicKey}`;
}

/** `gone` when the browser is no longer subscribed. */
export async function sendWebPush(
  subscription: WebSubscription,
  { payload, ttlSeconds, urgent, collapseKey }: Outgoing,
  keys: VapidKeys,
): Promise<Delivery> {
  const response = await post(subscription.endpoint, {
    headers: {
      Authorization: await vapidAuthorization(subscription.endpoint, keys),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(ttlSeconds),
      Urgency: urgent ? 'high' : 'normal',
      ...(collapseKey && { Topic: collapseKey }),
    },
    body: new Uint8Array(encrypt(Buffer.from(JSON.stringify(payload)), subscription)),
  });
  if (response.status === 404 || response.status === 410) return 'gone';
  if (!response.ok) throw new PushError(response.status);
  return 'accepted';
}
