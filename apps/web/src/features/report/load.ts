// What the server reads to render the pages of a report. Always fresh: a page must
// say "home" as soon as it is, and never keep showing a report that was withdrawn.
import { appConfig, formatCode, parseCode } from '@levy/shared';
import type { PublicLostReport } from '@levy/shared';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { ApiError } from '../../api/client';
import { lookupCode, lostReport } from '../../api/public';
import { readerHeaders } from '../../api/server';

/** The code of the address, only when it is written as on the posters. */
export function codeOfPath(segment: string): string | null {
  if (!segment.toUpperCase().startsWith(`${appConfig.codePrefix}-`)) return null;
  const code = parseCode(segment, appConfig.codePrefix);
  return code && formatCode(code, appConfig.codePrefix);
}

/** `null` when there is no such page, for whatever reason. */
export const loadReport = cache(async (segment: string): Promise<PublicLostReport | null> => {
  const code = codeOfPath(segment);
  if (!code) return null;
  // The API limits by address: the reader's, not that of this server.
  const reader = await readerHeaders();
  try {
    return await lostReport(code, { cache: 'no-store', headers: reader });
  } catch (error) {
    if (error instanceof ApiError && error.code === 'NOT_AVAILABLE') return null;
    throw error;
  }
});

/** The animal in adoption the code is of, since both share one kind of code. */
export async function adoptionOf(segment: string): Promise<string | null> {
  const code = codeOfPath(segment);
  if (!code) return null;
  const reader = await readerHeaders();
  try {
    const found = await lookupCode(code, { cache: 'no-store', headers: reader });
    return found.kind === 'adoption' ? found.animal.code : null;
  } catch (error) {
    if (error instanceof ApiError && error.code === 'NOT_AVAILABLE') return null;
    throw error;
  }
}

export async function requireReport(segment: string): Promise<PublicLostReport> {
  return (await loadReport(segment)) ?? notFound();
}
