import { useMemo, useSyncExternalStore } from 'react';
import { parseArea, rememberedAreaText, subscribeArea } from './remembered';
import type { Area } from './remembered';

/** `undefined` while it cannot be known: on the server and before the first paint. */
export function useArea(): Area | null | undefined {
  const stored = useSyncExternalStore(subscribeArea, rememberedAreaText, () => undefined);
  return useMemo(() => (stored === undefined ? undefined : parseArea(stored)), [stored]);
}
