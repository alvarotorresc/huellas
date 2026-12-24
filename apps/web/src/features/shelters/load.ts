// What the server reads to render the page of a shelter. Always fresh: one that
// was frozen or revoked leaves public at once.
import type { PublicShelterPage } from '@huellas/shared';
import { cache } from 'react';
import { ApiError } from '../../api/client';
import { shelterPage } from '../../api/directory';
import { readerHeaders } from '../../api/server';

/** `null` when there is no such page, for whatever reason. */
export const loadShelter = cache(async (id: string): Promise<PublicShelterPage | null> => {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  // The API limits by address: the reader's, not that of this server.
  const reader = await readerHeaders();
  try {
    return await shelterPage(id, { cache: 'no-store', headers: reader });
  } catch (error) {
    if (error instanceof ApiError && error.code === 'NOT_AVAILABLE') return null;
    throw error;
  }
});
