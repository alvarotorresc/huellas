// The session token and the key of the device, held in memory and kept by the
// phone. Nothing of it is written where a backup or a file browser reaches.
import type { SecretStore } from '../api/credentials';
import type { VaultPlugin } from './plugins';

export const SECRET_NAMES = ['session-token', 'device-key'];

export function vaultSecrets(vault: VaultPlugin): SecretStore {
  const held = new Map<string, string>();
  /** Written or removed since the start: what is read late must not undo it. */
  const changed = new Set<string>();

  const ready: Promise<void> = Promise.all(
    SECRET_NAMES.map(async (name) => {
      const { value } = await vault.get({ name });
      if (value !== null && !changed.has(name)) held.set(name, value);
    }),
  ).then(
    () => undefined,
    // Without it the person signs in again; nothing else is lost.
    () => undefined,
  );

  // The phone runs the calls in the order they are sent, so only the first reading
  // is waited for: a screen that is about to be left still sends what it wrote.
  let loaded = false;
  void ready.then(() => (loaded = true));
  const later = (step: () => Promise<void>) => {
    void (loaded ? step() : ready.then(step)).catch(() => undefined);
  };

  return {
    ready,
    read: (name) => held.get(name) ?? null,
    write(name, value) {
      changed.add(name);
      held.set(name, value);
      later(() => vault.set({ name, value }));
      return true;
    },
    remove(name) {
      changed.add(name);
      held.delete(name);
      later(() => vault.remove({ name }));
    },
  };
}
