// What identifies this browser or phone to the API. A browser holds its session in
// a cookie that no script can read; the packaged app is given a token and the key
// of the device, which it sends itself.
import { readStored, removeStored, writeStored } from './storage';

const TOKEN = 'session-token';
const DEVICE_KEY = 'device-key';
export const SESSION_ENDED = 'session-ended';
/** The phone handed over, late, a secret that had been given up on. */
export const SESSION_READ = 'session-read';

/** Where the two secrets live. The Android app puts the store of the phone here. */
export interface SecretStore {
  read: (name: string) => string | null;
  write: (name: string, value: string) => boolean;
  remove: (name: string) => void;
  /** A store that has to be read first says when it can be asked. */
  ready?: Promise<void>;
  /** Whether a secret that is not there may still be kept, unread. */
  unread?: (name: string) => boolean;
}

let secrets: SecretStore = { read: readStored, write: writeStored, remove: removeStored };

export function keepSecretsIn(store: SecretStore): void {
  secrets = store;
}

export const credentialsReady = (): Promise<void> => secrets.ready ?? Promise.resolve();

/** The session may be there without this page having it: nothing can be said about it. */
export const sessionUnread = (): boolean => secrets.unread?.(TOKEN) ?? false;

export function credentialHeaders(): [string, string][] {
  if (typeof window === 'undefined') return [];
  const token = secrets.read(TOKEN);
  const key = secrets.read(DEVICE_KEY);
  return [
    ...(token ? [['Authorization', `Bearer ${token}`] as [string, string]] : []),
    ...(key ? [['X-Known-Device', key] as [string, string]] : []),
  ];
}

export function keepCredentials({
  token,
  deviceKey,
}: {
  token?: string;
  deviceKey?: string;
}): void {
  if (token) secrets.write(TOKEN, token);
  // It outlives the session: it is what says this device has been here before.
  if (deviceKey) secrets.write(DEVICE_KEY, deviceKey);
}

export const forgetToken = (): void => secrets.remove(TOKEN);

/** The API no longer knows the session: whoever shows it has to hear. */
export function sessionEnded(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(SESSION_ENDED));
}
