// The reports of the signed-in person and the sightings put in front of each.
import type { OwnerLostReport, OwnerMatch } from '@huellas/shared';
import { useCallback } from 'react';
import { reportMatches, reports } from '../../api/owner';
import { useLoad } from '../shell/useLoad';

export function useReports(signedIn: boolean) {
  return useLoad<OwnerLostReport[]>(signedIn ? reports : null);
}

export function useMatches(reportId: string | undefined) {
  const load = useCallback((signal: AbortSignal) => reportMatches(reportId!, signal), [reportId]);
  return useLoad<OwnerMatch[]>(reportId ? load : null);
}

/** The report in the address, by id or by code, or else the one still open. */
export function chosenReport(
  list: OwnerLostReport[],
  id: string | null,
  code: string | null = null,
): OwnerLostReport | undefined {
  if (id) return list.find((report) => report.id === id);
  if (code) return list.find((report) => report.code === code);
  return list.find((report) => report.status === 'OPEN');
}

/** What still waits for an answer. */
export const pendingCount = (matches: OwnerMatch[]): number =>
  matches.filter((match) => match.status === 'PENDING').length;
