// The draft on screen and on the device, always the same.
import { useCallback, useRef, useState } from 'react';
import {
  clearDraft,
  emptyDraft,
  isStarted,
  loadDraft,
  saveDraft,
} from '../../drafts/sighting-draft';
import type { SightingDraft } from '../../drafts/sighting-draft';

/** `inCustody` is the answer that some entries bring, over the one that was kept. */
export function useDraft(fromReportCode: string | undefined, inCustody?: boolean) {
  // Only ever rendered on the client, so what was kept can be read at once.
  const [restored] = useState(() => {
    const kept = loadDraft();
    // Coming from the page of another report starts a new one.
    const same = !fromReportCode || kept?.fromReportCode === fromReportCode;
    return kept && isStarted(kept) && same ? kept : null;
  });
  const [draft, setDraft] = useState<SightingDraft>(() => {
    const start = restored ?? emptyDraft(fromReportCode);
    return inCustody === undefined ? start : { ...start, inCustody };
  });
  const [kept, setKept] = useState<'all' | 'without-photo' | 'nothing'>('all');
  const draftRef = useRef(draft);

  const update = useCallback((changes: Partial<SightingDraft>) => {
    draftRef.current = { ...draftRef.current, ...changes };
    setDraft(draftRef.current);
    if (isStarted(draftRef.current)) setKept(saveDraft(draftRef.current));
  }, []);

  /** The answer of an entry: on its own it is nothing that would be a pity to lose. */
  const preset = useCallback((changes: Pick<SightingDraft, 'inCustody'>) => {
    draftRef.current = { ...draftRef.current, ...changes };
    setDraft(draftRef.current);
    if (draftRef.current.species) setKept(saveDraft(draftRef.current));
  }, []);

  /** Forgets everything, on screen and on the device. */
  const reset = useCallback((code?: string) => {
    clearDraft();
    draftRef.current = emptyDraft(code);
    setDraft(draftRef.current);
  }, []);

  return { draft, draftRef, update, preset, reset, restored: restored !== null, kept };
}
