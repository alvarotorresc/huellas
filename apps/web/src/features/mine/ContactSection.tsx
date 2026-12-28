'use client';

// How to reach whoever saw it, once confirmed.
import type { OwnerMatch, RevealedContactDto } from '@levy/shared';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import { matchContact } from '../../api/owner';
import { ContactCard } from '../../ui/ContactCard';
import { ErrorState } from '../../ui/States';
import { photoSource } from '../animal/photo';
import { useErrorText } from '../shell/useErrorText';
import styles from './Mine.module.css';

interface Props {
  match: OwnerMatch;
  /** What deciding answered; without it, it is read again. */
  given?: RevealedContactDto;
  /** There is a way to reach them. Many who saw it in passing leave none. */
  onReachable: () => void;
}

export const isReachable = (contact: RevealedContactDto): boolean =>
  contact.kind === 'SHELTER' || Boolean(contact.phone || contact.email);

export function ContactSection({ match, given, onReachable }: Props) {
  const t = useTranslations('mine');
  const errorText = useErrorText();
  const [read, setRead] = useState<RevealedContactDto | 'none'>();
  const [problem, setProblem] = useState<unknown>();
  const [attempt, setAttempt] = useState(0);
  const contact = given ?? read;
  const needed = !given;

  useEffect(() => {
    if (!needed) return;
    const controller = new AbortController();
    matchContact(match.id, controller.signal).then(setRead, (error: unknown) => {
      if (controller.signal.aborted) return;
      // A sighting seen in passing may have left nothing to reach them by.
      if (error instanceof ApiError && error.code === 'NOT_FOUND') setRead('none');
      else setProblem(error);
    });
    return () => controller.abort();
  }, [needed, match.id, attempt]);

  const reachable = contact !== undefined && contact !== 'none' && isReachable(contact);
  useEffect(() => {
    if (reachable) onReachable();
  }, [reachable, onReachable]);

  if (problem !== undefined && !contact) {
    return (
      <ErrorState
        title={t('contactFailed')}
        body={errorText(problem)}
        retryLabel={t('retry')}
        onRetry={() => {
          setProblem(undefined);
          setAttempt((n) => n + 1);
        }}
      />
    );
  }
  if (!contact) return <p role="status">{t('loading')}</p>;

  const person = contact === 'none' ? null : contact;
  if (!person || !isReachable(person)) return <p className={styles.waiting}>{t('noContact')}</p>;

  const { sighting } = match;
  // Said to the owner: the catalogue words it as whoever has the animal would.
  const where =
    person.kind === 'PERSON' && person.currentLocation
      ? t(`where.${person.currentLocation}`)
      : undefined;

  return (
    <>
      {/* Whoever left an address has been written to about this. */}
      {person.kind === 'PERSON' && person.email && <p>{t('told')}</p>}
      <ContactCard
        name={
          person.kind === 'SHELTER' ? person.name : t(sighting.inCustody ? 'holder' : 'witness')
        }
        district={[sighting.areaLabel, where].filter(Boolean).join(' · ')}
        phone={person.kind === 'SHELTER' ? person.publicPhone : person.phone}
        email={person.kind === 'SHELTER' ? person.publicEmail : person.email}
        photo={sighting.photo ? photoSource(sighting.photo, 'thumb') : undefined}
      />
    </>
  );
}
