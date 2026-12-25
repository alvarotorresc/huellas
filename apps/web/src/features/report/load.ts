// What the server reads to render the pages of a report. Always fresh: a page must
// say "home" as soon as it is, and never keep showing a report that was withdrawn.
import { appConfig, formatCode, parseCode } from '@levy/shared';
import type { PublicLostReport } from '@levy/shared';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { ApiError } from '../../api/client';
import { lookupCode, lostReport } from '../../api/public';
import { readerHeaders } from '../../api/server';
import { routesFor } from '../shell/routes';

const NOWHERE = new Set(['NOT_AVAILABLE', 'TOO_MANY_REQUESTS']);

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

/**
 * Where a code that is not of a report leads: the animal in adoption it is of, or the
 * report of the animal that carries it. Nowhere for whoever is trying one after another.
 */
export async function elsewhere(segment: string, locale: string): Promise<string | null> {
  const code = codeOfPath(segment);
  if (!code) return null;
  const reader = await readerHeaders();
  try {
    const found = await lookupCode(code, { cache: 'no-store', headers: reader });
    const routes = routesFor(locale);
    if (found.kind === 'adoption') return routes.adoption(found.animal.code);
    return found.report.code === code ? null : routes.report(found.report.code);
  } catch (error) {
    if (error instanceof ApiError && NOWHERE.has(error.code)) return null;
    throw error;
  }
}

export async function requireReport(segment: string): Promise<PublicLostReport> {
  return (await loadReport(segment)) ?? notFound();
}
