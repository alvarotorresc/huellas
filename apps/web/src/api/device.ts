import { readStored, writeStored } from './storage';

/** An identifier of this installation, which the API uses to limit abuse. */
export function deviceId(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  const stored = readStored('device');
  if (stored) return stored;
  const created = window.crypto.randomUUID();
  return writeStored('device', created) ? created : undefined;
}
