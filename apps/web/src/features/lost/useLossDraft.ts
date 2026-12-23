// The loss on screen and on the device, the same in every tab.
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  clearLoss,
  emptyLoss,
  isStarted,
  loadLoss,
  LOSS_DRAFT,
  saveLoss,
} from '../../drafts/loss-draft';
import type { LossDraft } from '../../drafts/loss-draft';

export function useLossDraft() {
  // Only ever rendered on the client, so what was kept can be read at once.
  const [restored] = useState(() => {
    const kept = loadLoss();
    return kept && isStarted(kept) ? kept : null;
  });
  const [draft, setDraft] = useState<LossDraft>(() => restored ?? emptyLoss());
  const [kept, setKept] = useState<'all' | 'without-photo' | 'nothing'>('all');
  const draftRef = useRef(draft);

  const update = useCallback((changes: Partial<LossDraft>) => {
    draftRef.current = { ...draftRef.current, ...changes };
    setDraft(draftRef.current);
    if (isStarted(draftRef.current)) setKept(saveLoss(draftRef.current));
  }, []);

  const reset = useCallback((next: Partial<LossDraft> = {}) => {
    clearLoss();
    draftRef.current = { ...emptyLoss(), ...next };
    setDraft(draftRef.current);
  }, []);

  // What another tab did to it: what it sent is not sent again from here.
  useEffect(() => {
    const moved = (event: StorageEvent) => {
      if (!event.key?.endsWith(LOSS_DRAFT)) return;
      const other = loadLoss();
      if (!other) return;
      draftRef.current = other;
      setDraft(other);
    };
    window.addEventListener('storage', moved);
    return () => window.removeEventListener('storage', moved);
  }, []);

  return { draft, draftRef, update, reset, restored: restored !== null, kept };
}
