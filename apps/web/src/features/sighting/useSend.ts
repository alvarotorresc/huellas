// Sending: once however many times it is tried, and on its own as soon as the
// connection comes back.
import type { CreatedSighting } from '@huellas/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { CaptchaSource } from '../../api/captcha';
import { ApiError } from '../../api/client';
import { publishSighting } from '../../api/sightings';
import { payloadOf } from '../../drafts/payload';
import type { SightingDraft } from '../../drafts/sighting-draft';
import { fromDataUrl } from '../../photos/reduce';
import { useFeedback } from '../../platform/FeedbackContext';

interface Options {
  draftRef: RefObject<SightingDraft>;
  update: (changes: Partial<SightingDraft>) => void;
  captcha: CaptchaSource;
  onSent: (created: CreatedSighting) => void;
}

export function useSend({ draftRef, update, captcha, onSent }: Options) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const busyRef = useRef(false);
  const { vibrate } = useFeedback();

  const send = useCallback(async () => {
    const draft = draftRef.current;
    const data = payloadOf(draft);
    if (!data || busyRef.current) return;
    busyRef.current = true;
    setSending(true);

    // Kept before it travels: a page closed halfway retries the same sighting.
    const key = draft.key ?? window.crypto.randomUUID();
    if (!draft.key) update({ key });
    const photo = draft.photo ? fromDataUrl(draft.photo.dataUrl) : null;
    const attempt = async () =>
      publishSighting({ ...data, captcha: await captcha.take() }, photo, key);

    try {
      let created: CreatedSighting;
      try {
        created = await attempt();
      } catch (failure) {
        // A check that went stale on the way is solved again, once.
        const stale =
          failure instanceof ApiError &&
          (failure.code === 'CAPTCHA_INVALID' || failure.code === 'CAPTCHA_REQUIRED');
        if (!stale) throw failure;
        created = await attempt();
      }
      setError(null);
      vibrate('success');
      onSent(created);
    } catch (failure) {
      vibrate('error');
      setError(failure instanceof ApiError ? failure : new ApiError('INTERNAL_ERROR'));
    } finally {
      busyRef.current = false;
      setSending(false);
    }
  }, [captcha, draftRef, onSent, update, vibrate]);

  useEffect(() => {
    if (!error?.offline) return;
    const resume = () => void send();
    window.addEventListener('online', resume);
    return () => window.removeEventListener('online', resume);
  }, [error, send]);

  return { send, sending, error, clear: useCallback(() => setError(null), []) };
}
