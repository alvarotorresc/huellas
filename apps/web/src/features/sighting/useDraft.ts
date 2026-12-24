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

export function useDraft(fromReportCode: string | undefined) {
  // Only ever rendered on the client, so what was kept can be read at once.
  const [restored] = useState(() => {
    const kept = loadDraft();
    // Coming from the page of another report starts a new one.
    const same = !fromReportCode || kept?.fromReportCode === fromReportCode;
    return kept && isStarted(kept) && same ? kept : null;
  });
  const [draft, setDraft] = useState<SightingDraft>(() => restored ?? emptyDraft(fromReportCode));
  const [kept, setKept] = useState<'all' | 'without-photo' | 'nothing'>('all');
  const draftRef = useRef(draft);

  const update = useCallback((changes: Partial<SightingDraft>) => {
    draftRef.current = { ...draftRef.current, ...changes };
    setDraft(draftRef.current);
    if (isStarted(draftRef.current)) setKept(saveDraft(draftRef.current));
  }, []);

  /** Forgets everything, on screen and on the device. */
  const reset = useCallback((code?: string) => {
    clearDraft();
    draftRef.current = emptyDraft(code);
    setDraft(draftRef.current);
  }, []);

  return { draft, draftRef, update, reset, restored: restored !== null, kept };
}
