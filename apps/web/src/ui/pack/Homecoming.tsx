'use client';

import { DownloadSimple, ShareNetwork } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { useFeedback } from '../../platform/FeedbackContext';
import { Button } from '../Button';
import { enter } from '../motion';
import { Photo } from '../Photo';
import type { PhotoSource } from '../Photo';
import { StatusTag } from '../StatusTag';
import styles from './Homecoming.module.css';
import { PackCharacter } from './PackCharacter';

/** They stand on the edge of the photo, one after another. */
const FRIENDS = [
  { character: 'mongrel', look: [0.5, 0.8] },
  { character: 'dachshund', look: [0.3, 0.8] },
  { character: 'alleycat', look: [-0.6, 0.8] },
] as const;

interface Props {
  name: string;
  /** Missing on a public page, which keeps no photo of a closed report. */
  photo?: PhotoSource;
  /** When it was lost, when it came back and who to thank. */
  children: ReactNode;
  /** What to do next: by default, sharing the news and saving the picture. */
  actions?: ReactNode;
  onShare?: () => void;
  onSave?: () => void;
  /** Sounds and vibrates once on appearing. Only at the moment it happens. */
  celebrate?: boolean;
}

/**
 * The animal is home: the one celebration of the product. It is only for a
 * report closed because the animal came back.
 */
export function Homecoming({
  name,
  photo,
  children,
  actions,
  onShare,
  onSave,
  celebrate = false,
}: Props) {
  const t = useTranslations('homecoming');
  const feedback = useFeedback();
  const frameRef = useRef<HTMLDivElement>(null);
  const doneRef = useRef(false);

  useEffect(() => {
    enter(frameRef.current, { transform: 'scale(0.97)', opacity: 0 }, { duration: 600 });
    if (celebrate && !doneRef.current) {
      doneRef.current = true;
      feedback.play('home');
      feedback.vibrate('success');
    }
  }, [celebrate, feedback]);

  return (
    <section className={styles.home}>
      <div className={styles.inner}>
        <div className={styles.stage}>
          <div className={styles.friends}>
            {FRIENDS.map(({ character, look }, index) => (
              <PackCharacter
                key={character}
                character={character}
                mood="happy"
                look={look}
                peek
                peekDelay={520 + index * 110}
              />
            ))}
          </div>
          <div ref={frameRef} className={photo ? styles.photo : styles.floor}>
            {photo && <Photo {...photo} alt={t('photo', { name })} priority />}
          </div>
        </div>
        <div className={styles.words}>
          <StatusTag status="home" />
          <h1>{t('title', { name })}</h1>
          <p>{children}</p>
          <div className={styles.actions}>
            {actions}
            {onShare && (
              <Button
                inline
                onClick={onShare}
                icon={<ShareNetwork weight="bold" aria-hidden="true" />}
              >
                {t('share')}
              </Button>
            )}
            {onSave && (
              <Button
                inline
                variant="secondary"
                onClick={onSave}
                icon={<DownloadSimple weight="bold" aria-hidden="true" />}
              >
                {t('save')}
              </Button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
