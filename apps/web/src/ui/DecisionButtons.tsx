'use client';

import { Check, Phone } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { useFeedback } from '../platform/FeedbackContext';
import { Button } from './Button';
import styles from './DecisionButtons.module.css';
import { StatusTag } from './StatusTag';

export type Decision = 'accepted' | 'rejected' | 'unsure';

/** A second tap faster than this is the same tap twice, not an answer. */
export const CONFIRM_GUARD_MS = 400;

interface Props {
  /** The animal the sighting is being compared with. */
  name: string;
  /** Accepting shows the other person's phone, and tells them. */
  revealsContact?: boolean;
  decision: Decision | null;
  onDecide: (decision: Decision) => void;
  onChange: () => void;
  /** Starts on the second tap. */
  initiallyArmed?: boolean;
  busy?: boolean;
  /** Off for a report that is not published yet: nothing can be confirmed. */
  canAccept?: boolean;
}

/**
 * The three answers to a sighting. Accepting asks for a second tap on the same
 * spot; the other two are taken at once and can be undone.
 *
 * Nothing here celebrates and no mascot belongs here.
 */
export function DecisionButtons({
  name,
  revealsContact = false,
  decision,
  onDecide,
  onChange,
  initiallyArmed = false,
  busy = false,
  canAccept = true,
}: Props) {
  const t = useTranslations('decision');
  const { vibrate } = useFeedback();
  const [armed, setArmed] = useState(initiallyArmed);
  const armedAtRef = useRef(0);
  const usedRef = useRef(false);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const changeRef = useRef<HTMLButtonElement>(null);

  // The pressed button goes away with each answer: the focus follows the answer.
  useEffect(() => {
    if (!usedRef.current) return;
    (decision ? changeRef : primaryRef).current?.focus();
  }, [decision]);

  const answer = (next: Decision) => {
    usedRef.current = true;
    setArmed(false);
    vibrate(next === 'accepted' ? 'success' : 'tap');
    onDecide(next);
  };

  const accept = (time: number) => {
    if (!armed) {
      armedAtRef.current = time;
      setArmed(true);
      vibrate('tap');
    } else if (time - armedAtRef.current >= CONFIRM_GUARD_MS) {
      answer('accepted');
    }
  };

  const escape = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && armed) {
      event.stopPropagation();
      setArmed(false);
      primaryRef.current?.focus();
    }
  };

  if (decision) {
    return (
      <div className={styles.done} data-grave role="group" aria-label={t('group', { name })}>
        <StatusTag status={decision} />
        <Button
          ref={changeRef}
          variant="secondary"
          inline
          onClick={() => {
            usedRef.current = true;
            vibrate('tap');
            onChange();
          }}
        >
          {t('change')}
        </Button>
      </div>
    );
  }

  const ConfirmIcon = revealsContact ? Phone : Check;

  return (
    <div
      className={styles.decision}
      data-grave
      role="group"
      aria-label={t('group', { name })}
      onKeyDown={escape}
    >
      {canAccept && (
        <Button
          ref={primaryRef}
          className={styles.wide}
          loading={busy}
          icon={armed ? <ConfirmIcon weight="bold" aria-hidden="true" /> : undefined}
          data-armed={armed || undefined}
          onClick={(event) => accept(event.timeStamp)}
        >
          {armed
            ? t(revealsContact ? 'confirmContact' : 'confirm', { name })
            : t('accept', { name })}
        </Button>
      )}
      {armed ? (
        <Button
          variant="text"
          className={styles.wide}
          disabled={busy}
          onClick={() => {
            setArmed(false);
            primaryRef.current?.focus();
          }}
        >
          {t('cancel')}
        </Button>
      ) : (
        <>
          <Button variant="secondary" disabled={busy} onClick={() => answer('rejected')}>
            {t('reject')}
          </Button>
          <Button variant="secondary" disabled={busy} onClick={() => answer('unsure')}>
            {t('unsure')}
          </Button>
        </>
      )}
      <p className="visually-hidden" role="status">
        {armed ? t('armed', { name }) : ''}
      </p>
    </div>
  );
}
