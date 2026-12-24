// Web Push needs the VAPID variables and the Android app the service account of a
// Firebase project. Without them nothing is pushed and what has an email goes by it.
import { readFileSync } from 'node:fs';
import { appConfig } from '@huellas/shared';
import { z } from 'zod';
import type { FcmAccount } from './fcm.js';
import type { VapidKeys } from './web-push.js';

export const PUSH_CONFIG = Symbol('PushConfig');

export interface PushConfig {
  webPush?: VapidKeys;
  fcm?: FcmAccount;
  /** Whether the server may send to the address a browser gave. */
  isPushService(endpoint: string): boolean;
}

/** The push services of the browsers. Any other address is refused. */
const PUSH_SERVICES = [
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
  'push.apple.com',
  'notify.windows.com',
];

export function isKnownPushService(endpoint: string): boolean {
  const url = URL.parse(endpoint);
  if (!url || url.protocol !== 'https:' || url.port || url.username || url.password) return false;
  return PUSH_SERVICES.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
}

const vapid = z.object({
  VAPID_PUBLIC_KEY: z.string().regex(/^[\w-]{87}$/),
  VAPID_PRIVATE_KEY: z.string().regex(/^[\w-]{43}$/),
  VAPID_SUBJECT: z
    .string()
    .regex(/^(mailto:|https:\/\/)/)
    .default(`https://${appConfig.domain}`),
});

const serviceAccount = z.object({
  project_id: z.string().min(1),
  client_email: z.email(),
  private_key: z.string().min(1),
  token_uri: z.url({ protocol: /^https$/ }),
});

const FCM_API = 'https://fcm.googleapis.com';

export function parsePushConfig(source: Record<string, string | undefined>): PushConfig {
  // An empty variable is an unset one.
  const set = Object.fromEntries(Object.entries(source).filter(([, value]) => value));
  const config: PushConfig = { isPushService: isKnownPushService };

  if (set.VAPID_PUBLIC_KEY || set.VAPID_PRIVATE_KEY) {
    const keys = vapid.safeParse(set);
    if (!keys.success) {
      throw new Error(`Invalid environment variables:\n${z.prettifyError(keys.error)}`);
    }
    const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = keys.data;
    config.webPush = {
      publicKey: VAPID_PUBLIC_KEY,
      privateKey: VAPID_PRIVATE_KEY,
      subject: VAPID_SUBJECT,
    };
  }
  if (set.FCM_CREDENTIALS_FILE) config.fcm = readAccount(set.FCM_CREDENTIALS_FILE);
  return config;
}

function readAccount(path: string): FcmAccount {
  let account: z.infer<typeof serviceAccount>;
  try {
    account = serviceAccount.parse(JSON.parse(readFileSync(path, 'utf8')));
  } catch {
    // The cause would quote the key.
    throw new Error('Invalid environment variable: FCM_CREDENTIALS_FILE');
  }
  return {
    projectId: account.project_id,
    clientEmail: account.client_email,
    privateKey: account.private_key,
    tokenUrl: account.token_uri,
    apiUrl: FCM_API,
  };
}
