// What the server reads to render the pages of a report. Always fresh: a page must
// say "home" as soon as it is, and never keep showing a report that was withdrawn.
import { appConfig, formatCode, parseCode } from '@huellas/shared';
import type { PublicLostReport } from '@huellas/shared';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { ApiError } from '../../api/client';
import { lostReport } from '../../api/public';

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
  const forwarded = (await headers()).get('x-forwarded-for');
  try {
    return await lostReport(code, {
      cache: 'no-store',
      headers: forwarded ? { 'x-forwarded-for': forwarded } : undefined,
    });
  } catch (error) {
    if (error instanceof ApiError && error.code === 'NOT_AVAILABLE') return null;
    throw error;
  }
});

export async function requireReport(segment: string): Promise<PublicLostReport> {
  return (await loadReport(segment)) ?? notFound();
}
