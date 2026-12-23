// Stand-ins for the push services, on this machine: a browser's push service that
// stores what it gets, and Firebase with its token endpoint. The browser side of
// Web Push is written here on its own, to read what the server sends.
import {
  createDecipheriv,
  createECDH,
  createPublicKey,
  generateKeyPairSync,
  hkdfSync,
  randomBytes,
} from 'node:crypto';
import { createServer } from 'node:http';
import type { IncomingHttpHeaders, Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { exportJWK, jwtVerify } from 'jose';
import type { PushConfig } from '../push.config.js';

export interface Request {
  path: string;
  headers: IncomingHttpHeaders;
  body: Buffer;
}

export interface Answer {
  status: number;
  body?: object;
}

async function listen(handle: (request: Request) => Promise<Answer> | Answer): Promise<Server> {
  const server = createServer((incoming, response) => {
    const chunks: Buffer[] = [];
    incoming.on('data', (chunk: Buffer) => chunks.push(chunk));
    incoming.on('end', () => {
      const request = {
        path: incoming.url!,
        headers: incoming.headers,
        body: Buffer.concat(chunks),
      };
      void Promise.resolve(handle(request)).then(({ status, body }) => {
        response.writeHead(status, { 'Content-Type': 'application/json' });
        response.end(body ? JSON.stringify(body) : undefined);
      });
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return server;
}

const address = (server: Server) => `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

function vapidKeys() {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  // In a JWK every part keeps its 32 bytes, leading zeros included.
  const { x, y, d } = privateKey.export({ format: 'jwk' });
  const point = [Buffer.from([4]), Buffer.from(x!, 'base64url'), Buffer.from(y!, 'base64url')];
  return {
    publicKey: Buffer.concat(point).toString('base64url'),
    privateKey: d!,
    subject: 'mailto:push@example.test',
  };
}

/** A browser subscribed to the fake push service. */
export function fakeBrowser(endpoint: string) {
  const pair = createECDH('prime256v1');
  pair.generateKeys();
  const auth = randomBytes(16);
  const keys = {
    p256dh: pair.getPublicKey().toString('base64url'),
    auth: auth.toString('base64url'),
  };

  return {
    endpoint,
    keys,
    subscription: { channel: 'WEB_PUSH' as const, credential: { endpoint, keys } },
    /** What the browser would hand to the application. */
    read(body: Buffer): Record<string, string> {
      const salt = body.subarray(0, 16);
      const length = body.readUInt8(20);
      const serverKey = body.subarray(21, 21 + length);
      const sealed = body.subarray(21 + length);
      const derive = (secret: Buffer, seed: Buffer, info: Buffer, bytes: number) =>
        Buffer.from(hkdfSync('sha256', secret, seed, info, bytes));
      const material = derive(
        pair.computeSecret(serverKey),
        auth,
        Buffer.concat([Buffer.from('WebPush: info\0'), pair.getPublicKey(), serverKey]),
        32,
      );
      const decipher = createDecipheriv(
        'aes-128-gcm',
        derive(material, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16),
        derive(material, salt, Buffer.from('Content-Encoding: nonce\0'), 12),
      );
      decipher.setAuthTag(sealed.subarray(-16));
      const plain = Buffer.concat([decipher.update(sealed.subarray(0, -16)), decipher.final()]);
      return JSON.parse(plain.subarray(0, -1).toString()) as Record<string, string>;
    },
  };
}

export async function fakePushServices() {
  /** Messages the browsers' service and Firebase took. */
  const web: Request[] = [];
  const fcm: { token: string; data: Record<string, string>; android: Record<string, string> }[] =
    [];
  /** What each endpoint or registration answers instead of taking the message. */
  const refusals = new Map<string, Answer>();
  const counts = { tokens: 0 };

  const rsa = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const server = await listen(async (request) => {
    if (request.path === '/token') {
      const assertion = new URLSearchParams(request.body.toString()).get('assertion')!;
      await jwtVerify(assertion, createPublicKey(rsa.publicKey), {
        audience: `${base}/token`,
        issuer: 'push@project.example.test',
      });
      counts.tokens += 1;
      return { status: 200, body: { access_token: 'granted', expires_in: 3600 } };
    }
    if (request.path === '/v1/projects/test-project/messages:send') {
      if (request.headers.authorization !== 'Bearer granted') return { status: 401 };
      const { message } = JSON.parse(request.body.toString()) as { message: (typeof fcm)[number] };
      const refusal = refusals.get(message.token);
      if (refusal) return refusal;
      fcm.push(message);
      return { status: 200, body: { name: 'sent' } };
    }
    const refusal = refusals.get(request.path);
    if (refusal) return refusal;
    web.push(request);
    return { status: 201 };
  });
  const base = address(server);
  const keys = vapidKeys();

  const config: PushConfig = {
    webPush: keys,
    fcm: {
      projectId: 'test-project',
      clientEmail: 'push@project.example.test',
      privateKey: rsa.privateKey,
      tokenUrl: `${base}/token`,
      apiUrl: base,
    },
    isPushService: (endpoint) => endpoint.startsWith(`${base}/`),
  };

  return {
    config,
    web,
    fcm,
    counts,
    browser: (name = randomBytes(8).toString('hex')) => fakeBrowser(`${base}/push/${name}`),
    refuse: (target: string, answer: Answer) => refusals.set(target.replace(base, ''), answer),
    accept: (target: string) => refusals.delete(target.replace(base, '')),
    /** Checks the proof of who sent a Web Push message. */
    async verifyVapid(header: string) {
      const [, token, key] = /^vapid t=([\w.-]+), k=([\w-]+)$/.exec(header)!;
      const point = Buffer.from(keys.publicKey, 'base64url');
      const jwk = await exportJWK(
        createPublicKey({
          format: 'jwk',
          key: {
            kty: 'EC',
            crv: 'P-256',
            x: point.subarray(1, 33).toString('base64url'),
            y: point.subarray(33).toString('base64url'),
          },
        }),
      );
      const verified = await jwtVerify(token!, createPublicKey({ format: 'jwk', key: jwk }), {
        audience: base,
      });
      return { ...verified.payload, key };
    },
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
export type FakePushServices = Awaited<ReturnType<typeof fakePushServices>>;
