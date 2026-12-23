// A sign-in that is waiting for its email, kept so that going to the mail
// application and back, or the phone closing the page, loses nothing.
import { z } from 'zod';
import { readStored, removeStored, writeStored } from '../../api/storage';

const NAME = 'sign-in';
/** How long the link of an email works; its code lives a little less. */
export const LINK_MINUTES = 120;
export const CODE_MINUTES = 10;

const pendingSchema = z.object({
  email: z.string(),
  /** Only with a code: it goes with it. */
  requestId: z.string().optional(),
  sentAt: z.number(),
  /** Where to go on once signed in. */
  returnTo: z.string(),
});
export type Pending = z.infer<typeof pendingSchema>;

export function loadPending(now = Date.now()): Pending | null {
  const stored = readStored(NAME);
  if (!stored) return null;
  try {
    const pending = pendingSchema.parse(JSON.parse(stored));
    return now - pending.sentAt < LINK_MINUTES * 60_000 ? pending : null;
  } catch {
    return null;
  }
}

/** Whether this browser asked for a link to `email` that could still be working. */
export const requestedHere = (email: string): boolean =>
  loadPending()?.email.trim().toLowerCase() === email.trim().toLowerCase();

export const keepPending = (pending: Pending): void => {
  writeStored(NAME, JSON.stringify(pending));
};
export const forgetPending = (): void => removeStored(NAME);
