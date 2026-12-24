'use client';

import { Copy, EnvelopeSimple, HandPalm, Phone } from '@phosphor-icons/react/dist/ssr';
import { appConfig } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import styles from './ContactCard.module.css';
import { enter } from './motion';
import { spokenPhone } from './phone';
import { Photo } from './Photo';
import type { PhotoSource } from './Photo';

interface Props {
  name: string;
  district: string;
  /** Whoever saw it may have left only one of the two. */
  phone?: string;
  email?: string;
  photo?: PhotoSource;
}

/** A contact that has just been shown, always with the warning about money. */
export function ContactCard({ name, district, phone, email, photo }: Props) {
  const t = useTranslations('contact');
  const cardRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);

  // It unrolls from the top: the answer that was expected has arrived.
  useEffect(() => {
    enter(
      cardRef.current,
      { clipPath: 'inset(0 0 100% 0 round 26px)', opacity: 0.4 },
      { duration: 250 },
    );
  }, []);

  const dial = phone ? `tel:${phone.replace(/\s/g, '')}` : `mailto:${email}`;

  return (
    <div className={styles.contact}>
      <div ref={cardRef} className={styles.card}>
        <div className={styles.who}>
          {photo && <Photo {...photo} alt="" className={styles.photo} />}
          <div>
            <p className={styles.name}>{name}</p>
            <p className={styles.district}>{district}</p>
          </div>
        </div>
        {phone && (
          <a className={styles.phone} href={dial}>
            {spokenPhone(phone)}
          </a>
        )}
        {email && (
          <button
            type="button"
            className={styles.email}
            aria-label={`${t('copy')}: ${email}`}
            onClick={() => {
              void navigator.clipboard?.writeText(email).then(() => setCopied(true));
            }}
          >
            {email}
            <Copy weight="bold" aria-hidden="true" />
          </button>
        )}
        <p role="status" className={styles.copied}>
          {copied ? t('copied') : ''}
        </p>
      </div>
      <p className={styles.scam}>
        <HandPalm weight="fill" aria-hidden="true" />
        {t('scam', { appName: appConfig.displayName })}
      </p>
      {(phone || email) && (
        <a className={styles.call} href={dial}>
          {phone ? (
            <Phone weight="fill" aria-hidden="true" />
          ) : (
            <EnvelopeSimple weight="fill" aria-hidden="true" />
          )}
          {t(phone ? 'call' : 'write')}
        </a>
      )}
    </div>
  );
}
