// The key to one's own sighting while the tab lives, so that reloading the page
// does not lose it. The lasting way back is the link sent by email.
import { appConfig } from '@huellas/shared';
import { z } from 'zod';

const NAME = `${appConfig.applicationId}:sighting-session`;

const sessionSchema = z.object({ sightingId: z.string(), sightingToken: z.string() });
export type SightingSession = z.infer<typeof sessionSchema>;

export function keepSession({ sightingId, sightingToken }: SightingSession): void {
  try {
    window.sessionStorage.setItem(NAME, JSON.stringify({ sightingId, sightingToken }));
  } catch {
    // Without storage the page still works until it is closed.
  }
}

export function forgetSession(): void {
  try {
    window.sessionStorage.removeItem(NAME);
  } catch {
    // Nothing was kept.
  }
}

export function keptSession(): SightingSession | null {
  try {
    return sessionSchema.parse(JSON.parse(window.sessionStorage.getItem(NAME) ?? 'null'));
  } catch {
    return null;
  }
}
