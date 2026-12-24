'use client';

// How the announcement is looking while it is being written: what everybody will read,
// and under it what stays out. It never gets a phone number, an email or an address.
import { Camera, CaretDown, Clock, LockSimple, MapPin } from '@phosphor-icons/react/dist/ssr';
import type { Sex } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Photo } from '../../ui/Photo';
import type { PhotoSource } from '../../ui/Photo';
import { StatusTag } from '../../ui/StatusTag';
import { WIDE_SCREEN, useMedia } from '../shell/useMedia';
import styles from './Preview.module.css';

interface Props {
  title?: string;
  status: 'lost' | 'seen' | 'inCustody';
  sex?: Sex;
  photo?: PhotoSource;
  /** What is not known yet is drawn as a gap that says what goes there. */
  name?: string;
  missingName: string;
  description?: string;
  /** Collar, coat and marks, each in a sentence. */
  details?: readonly string[];
  /** The words of whoever writes it. */
  note?: string;
  /** A neighbourhood or a town, never the address. */
  place?: string;
  time?: string;
  /** What is asked and does not reach the web. */
  hidden: readonly string[];
}

export function Preview({ title, hidden, ...card }: Props) {
  const t = useTranslations('flow');
  // Beside the form there is room for it; on a phone it waits to be asked for.
  const wide = useMedia(WIDE_SCREEN);
  const content = (
    <>
      <Card {...card} />
      <div className={styles.hidden}>
        <h3>{t('hidden')}</h3>
        <ul>
          {hidden.map((each) => (
            <li key={each}>
              <LockSimple weight="bold" aria-hidden="true" />
              {each}
            </li>
          ))}
        </ul>
      </div>
    </>
  );

  return wide ? (
    <section className={styles.preview} aria-labelledby="preview-title">
      <h2 id="preview-title">{title ?? t('preview')}</h2>
      {content}
    </section>
  ) : (
    <details className={styles.preview}>
      <summary>
        {title ?? t('preview')}
        <CaretDown weight="bold" aria-hidden="true" />
      </summary>
      {content}
    </details>
  );
}

function Card(props: Omit<Props, 'title' | 'hidden'>) {
  const { status, sex, photo, name, missingName, description, details, note, place, time } = props;
  const t = useTranslations('flow');
  const words = details?.join(' ');

  return (
    <div className={styles.card}>
      {photo ? (
        <Photo {...photo} alt={t('photoAlt')} className={styles.photo} priority />
      ) : (
        <span className={`${styles.photo} ${styles.empty}`}>
          <Camera weight="bold" aria-hidden="true" />
          {t('missing.photo')}
        </span>
      )}
      <div className={styles.text}>
        <StatusTag status={status} sex={sex} />
        <p className={styles.name}>{name || <Missing>{missingName}</Missing>}</p>
        <p>{description || <Missing>{t('missing.looks')}</Missing>}</p>
        {words && <p>{words}</p>}
        {note && <p className={styles.note}>{note}</p>}
        <p className={styles.line}>
          <MapPin weight="bold" aria-hidden="true" />
          {place || <Missing>{t('missing.place')}</Missing>}
        </p>
        <p className={styles.line}>
          <Clock weight="bold" aria-hidden="true" />
          {time || <Missing>{t('missing.time')}</Missing>}
        </p>
      </div>
    </div>
  );
}

const Missing = ({ children }: { children: ReactNode }) => (
  <span className={styles.missing}>{children}</span>
);
