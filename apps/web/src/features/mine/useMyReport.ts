// The open report of whoever is signed in, for the home screen and the tab that
// leads to it. What was last known stays on the device, so that it is there at once
// and without signal.
import type { OwnerLostReport, OwnerMatch, PhotoDto } from '@huellas/shared';
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { reportMatches, reports } from '../../api/owner';
import { readStored, writeStored } from '../../api/storage';
import { useSession } from '../account/useSession';
import { useLoad } from '../shell/useLoad';
import { pendingCount } from './useReports';

const NAME = 'my-report';

export interface MyReport {
  id: string;
  name: string | null;
  species: 'DOG' | 'CAT';
  photo?: PhotoDto;
  total: number;
  pending: number;
  /** How many other reports are open besides this one. */
  others: number;
}

/** `first` is the open report to show; `open` counts all of them. */
export function summaryOf(first: OwnerLostReport, matches: OwnerMatch[], open: number): MyReport {
  return {
    id: first.id,
    name: first.name,
    species: first.species,
    photo: first.photos[0],
    total: matches.length,
    pending: pendingCount(matches),
    others: open - 1,
  };
}

async function read(signal: AbortSignal): Promise<MyReport | null> {
  const open = (await reports(signal)).filter((report) => report.status === 'OPEN');
  const [first] = open;
  return first ? summaryOf(first, await reportMatches(first.id, signal), open.length) : null;
}

const listeners = new Set<() => void>();
const subscribe = (changed: () => void) => {
  listeners.add(changed);
  return () => listeners.delete(changed);
};

export function keepMyReport(report: MyReport | null): void {
  writeStored(NAME, JSON.stringify(report));
  listeners.forEach((changed) => changed());
}

/**
 * `null` while signed out or with nothing open. With `fetch` off, only what was
 * kept: the screen of the report reads it itself.
 */
export function useMyReport(fetch = true): MyReport | null {
  const session = useSession();
  const kept = useSyncExternalStore(
    subscribe,
    () => readStored(NAME),
    () => null,
  );
  const load = useCallback((signal: AbortSignal) => read(signal), []);
  const { data } = useLoad(session && fetch ? load : null);

  useEffect(() => {
    if (data !== undefined) keepMyReport(data);
  }, [data]);

  if (!session || !kept) return null;
  return JSON.parse(kept) as MyReport | null;
}
