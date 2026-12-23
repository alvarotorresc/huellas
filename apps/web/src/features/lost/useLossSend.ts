// From what was told to a published report, one request at a time. Each one can be
// repeated, so a lost signal halfway only means pressing again.
import type { OwnerLostReport, OwnerMatch } from '@huellas/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { ApiError } from '../../api/client';
import {
  addReportPhoto,
  createReport,
  publishReport,
  report as readReport,
  reportMatches,
  setOwnerPhone,
  updateAnimalFromReport,
  updateReport,
} from '../../api/owner';
import { newKeys } from '../../drafts/loss-draft';
import type { LossDraft } from '../../drafts/loss-draft';
import { phoneOf } from '../../drafts/payload';
import { momentOf } from '../../drafts/payload';
import { fromDataUrl } from '../../photos/reduce';
import { animalOf } from '../animals/fields';

export type Sending = 'draft' | 'photo' | 'details' | 'publish';

export type Outcome =
  | { kind: 'published'; report: OwnerLostReport }
  | { kind: 'review'; report: OwnerLostReport; matches: OwnerMatch[] };

interface Options {
  draftRef: RefObject<LossDraft>;
  update: (changes: Partial<LossDraft>) => void;
  onDone: (outcome: Outcome) => void;
  /** Takes over a refusal that is answered on a step. Says whether it did. */
  onRefused: (error: ApiError) => boolean;
}

/** When the loss happened, as the API takes it. */
const lostAt = ({ timeChoice, occurredAt }: LossDraft) =>
  occurredAt ?? (timeChoice && timeChoice !== 'other' ? momentOf(timeChoice) : undefined);

export function useLossSend({ draftRef, update, onDone, onRefused }: Options) {
  const [sending, setSending] = useState<Sending | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const busyRef = useRef(false);
  /** Once the suggestions have been seen, trying again does not show them again. */
  const reviewedRef = useRef(false);

  /** Everything up to a complete draft in the API. Answers its suggestions. */
  const prepare = useCallback(async (): Promise<Outcome> => {
    const draft = () => draftRef.current;
    let { reportId } = draft();
    if (!reportId) {
      setSending('draft');
      const { animalId, values, keys } = draft();
      const made = await createReport(
        animalId ? { animalId } : { animal: animalOf(values)! },
        keys.report,
      );
      reportId = made.id;
      update({ reportId });
    }
    const { photo, photoSent, keys } = draft();
    if (photo && !photoSent) {
      setSending('photo');
      await addReportPhoto(reportId, fromDataUrl(photo.dataUrl), photo.focal, keys.photo);
      update({ photoSent: true });
    }
    setSending('details');
    const { values, location, showPhone, phone } = draft();
    const fields = animalOf(values);
    await updateReport(reportId, {
      ...(fields ?? {}),
      location: { lat: location!.lat, lng: location!.lng, source: location!.source },
      areaLabel: location!.areaLabel ?? null,
      lostAt: lostAt(draft()),
    });
    const number = showPhone ? phoneOf(phone) : undefined;
    if (number) await setOwnerPhone(reportId, number);

    const matches = await reportMatches(reportId);
    return { kind: 'review', report: await readReport(reportId), matches };
  }, [draftRef, update]);

  const publish = useCallback(
    async (reportId: string): Promise<Outcome> => {
      setSending('publish');
      const published = await publishReport(reportId, draftRef.current.keys.publish);
      // A profile born with this report gets its photo too, for next time. Nobody
      // waits for it: the report is already out.
      if (!draftRef.current.animalId) void updateAnimalFromReport(reportId).catch(() => undefined);
      return { kind: 'published', report: published };
    },
    [draftRef],
  );

  /**
   * `reviewed` publishes straight away: the suggestions, if any, have been seen.
   * Otherwise they are shown first when there are some.
   */
  const send = useCallback(
    async (reviewed = false) => {
      if (busyRef.current) return;
      busyRef.current = true;
      reviewedRef.current ||= reviewed;
      // A failure stays on screen until the new attempt ends, so nothing flickers.
      const run = async (): Promise<Outcome> => {
        const { reportId } = draftRef.current;
        if (reviewedRef.current && reportId) return publish(reportId);
        const prepared = await prepare();
        if (prepared.kind === 'review' && prepared.matches.length > 0) return prepared;
        return publish(prepared.report.id);
      };
      try {
        let outcome: Outcome;
        try {
          outcome = await run();
        } catch (failure) {
          // The draft was discarded from somewhere else, or its key was spent on
          // other content: start it again, once.
          const stale =
            failure instanceof ApiError &&
            ((failure.code === 'NOT_FOUND' && draftRef.current.reportId) ||
              failure.code === 'IDEMPOTENCY_KEY_REUSED');
          if (!stale) throw failure;
          update({ reportId: undefined, photoSent: false, keys: newKeys() });
          outcome = await run();
        }
        setError(null);
        onDone(outcome);
      } catch (failure) {
        const refusal = failure instanceof ApiError ? failure : new ApiError('INTERNAL_ERROR');
        setError(onRefused(refusal) ? null : refusal);
      } finally {
        busyRef.current = false;
        setSending(null);
      }
    },
    [draftRef, onDone, onRefused, prepare, publish, update],
  );

  // Without signal it waits, and carries on by itself when it comes back.
  useEffect(() => {
    if (!error?.offline) return;
    const resume = () => void send();
    window.addEventListener('online', resume);
    return () => window.removeEventListener('online', resume);
  }, [error, send]);

  /** Forgets the failure: what was told is about to change. */
  const clear = useCallback(() => {
    reviewedRef.current = false;
    setError(null);
  }, []);

  return { send, sending, error, clear };
}
