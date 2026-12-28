// Whether somebody is signed in here. The cookie cannot be read, so a mark is
// kept beside it: every tab hears when it changes, and the API has the last word.
import type { Me } from '@levy/shared';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { fetchMe, logout } from '../../api/account';

import {
  credentialsReady,
  forgetToken,
  SESSION_ENDED,
  SESSION_READ,
  sessionUnread,
} from '../../api/credentials';
import { readStored, removeStored, writeStored } from '../../api/storage';
import { clearLoss } from '../../drafts/loss-draft';
import { clearDraft } from '../../drafts/sighting-draft';
import { forgetOwnSightings } from '../sighting/own';
import { forgetSession } from '../sighting/session';

const MARK = 'session';
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((changed) => changed());

export function signedIn({
  email,
  shelters,
}: Pick<Me, 'email'> & Partial<Pick<Me, 'shelters'>>): void {
  writeStored(MARK, JSON.stringify({ email, shelters: shelters?.map(({ name }) => name) }));
  tell();
}

/** The session ended on its own: what was being written waits for coming back. */
function sessionLost(): void {
  forgetToken();
  removeStored(MARK);
  // The next person on this device must not see the animal of the last one.
  removeStored('my-report');
  tell();
}

/** Signed out on purpose: nothing of this person is left on the device. */
export function signedOut(): void {
  // Drafts hold the home, the phone and the address of whoever wrote them.
  clearLoss();
  clearDraft();
  forgetSession();
  forgetOwnSightings();
  sessionLost();
}

export async function signOut(): Promise<void> {
  await logout();
  signedOut();
}

/** Asks the API. Without an answer, what was known stays. */
export async function checkSession(): Promise<void> {
  try {
    signedIn(await fetchMe());
  } catch {
    // A 401 has already ended the session; anything else says nothing about it.
  }
}

function subscribe(changed: () => void): () => void {
  listeners.add(changed);
  // Whether the phone handed the session over is known once it has been read.
  void credentialsReady().then(changed);
  window.addEventListener('storage', changed);
  // Coming back from the mail application: the link may have signed in elsewhere.
  document.addEventListener('visibilitychange', changed);
  window.addEventListener(SESSION_ENDED, sessionLost);
  window.addEventListener(SESSION_READ, changed);
  return () => {
    listeners.delete(changed);
    window.removeEventListener('storage', changed);
    document.removeEventListener('visibilitychange', changed);
    window.removeEventListener(SESSION_ENDED, sessionLost);
    window.removeEventListener(SESSION_READ, changed);
  };
}

export interface Session {
  email: string | null;
  /** The names of the shelters this person runs, to offer the way to their panel. */
  shelters?: string[];
}

/** `undefined` while it cannot be known, `null` when signed out. */
export function useSession(): Session | null | undefined {
  const mark = useSyncExternalStore(
    subscribe,
    // Signed out for this visit if the phone never handed the session over.
    () => (sessionUnread() ? null : readStored(MARK)),
    () => undefined,
  );
  const session = useMemo(
    () => (mark ? (JSON.parse(mark) as Session) : (mark as null | undefined)),
    [mark],
  );
  useEffect(() => {
    if (mark) void checkOnce();
  }, [mark]);
  return session;
}

let checked: Promise<void> | null = null;
/** Once per visit is enough to find a session that ended while away. */
const checkOnce = () => (checked ??= checkSession());
export const forgetCheck = () => {
  checked = null;
};
