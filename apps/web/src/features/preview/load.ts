// What the server reads of a sighting to say what its link is about. Always fresh, as
// the page of a report.
import type { PublicSighting } from '@huellas/shared';
import { cache } from 'react';
import { ApiError } from '../../api/client';
import { publicSighting } from '../../api/public';
import { readerHeaders } from '../../api/server';

/** `null` when there is no such sighting, for whatever reason. */
export const loadSighting = cache(async (id: string): Promise<PublicSighting | null> => {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  // The API limits by address: the reader's, not that of this server.
  const reader = await readerHeaders();
  try {
    return await publicSighting(id, { cache: 'no-store', headers: reader });
  } catch (error) {
    if (error instanceof ApiError && error.code === 'NOT_AVAILABLE') return null;
    throw error;
  }
});
