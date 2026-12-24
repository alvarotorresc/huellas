import { useSyncExternalStore } from 'react';

const never = () => () => undefined;

/**
 * `false` on the server and without scripts: what would be a dead control there is
 * not drawn until it can work.
 */
export const useHydrated = (): boolean =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
