import { RecadoError } from 'recado-client';
import type { AcceptedNotification } from 'recado-client';

/**
 * Asks for a notification that may have been asked for before. A message is written
 * again on each attempt and a word can change, which the service answers with a
 * conflict: the first request had arrived. Then there is no answer to give, only
 * `undefined`.
 */
export async function askOnce(
  request: () => Promise<AcceptedNotification>,
): Promise<AcceptedNotification | undefined> {
  try {
    return await request();
  } catch (error) {
    if (error instanceof RecadoError && error.code === 'idempotency_conflict') return undefined;
    throw error;
  }
}
