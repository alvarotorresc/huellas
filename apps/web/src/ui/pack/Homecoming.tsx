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
import styles from './Homecoming.module.css';
import { PackCharacter } from './PackCharacter';

/** Four of them look out from behind the door, one after another. */
const FRIENDS = [
  { character: 'podenco', className: styles.first, look: [0.8, 0.9] },
  { character: 'mongrel', className: styles.second, look: [-0.4, -0.2] },
  { character: 'alleycat', className: styles.third, look: [-0.9, 0.8] },
  { character: 'waterdog', className: styles.fourth, look: [0.3, -0.2] },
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

/** Without a photo, this one sits in the doorway instead of standing behind it. */
const INSIDE = 'alleycat';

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
    <section className={styles.home} data-surface="block">
      <h1 className={styles.title}>{t('title', { name })}</h1>
      <div className={styles.stage}>
        <div className={[styles.door, !photo && styles.closed].filter(Boolean).join(' ')}>
          {FRIENDS.filter((friend) => photo || friend.character !== INSIDE).map(
            ({ character, className, look }, index) => (
              <div key={character} className={className}>
                <PackCharacter
                  character={character}
                  mood="happy"
                  look={look}
                  peek
                  peekDelay={520 + index * 110}
                />
              </div>
            ),
          )}
          <div ref={frameRef} className={styles.arch}>
            {photo ? (
              <Photo {...photo} alt={t('photo', { name })} className={styles.photo} priority />
            ) : (
              <div className={styles.resident}>
                <PackCharacter character={INSIDE} mood="happy" look={[0, 0.2]} peek />
              </div>
            )}
          </div>
        </div>
      </div>
      <div className={styles.foot}>
        <p>{children}</p>
        <div className={styles.actions}>
          {actions}
          {onShare && (
            <Button onClick={onShare} icon={<ShareNetwork weight="bold" aria-hidden="true" />}>
              {t('share')}
            </Button>
          )}
          {onSave && (
            <Button
              variant="secondary"
              onClick={onSave}
              icon={<DownloadSimple weight="bold" aria-hidden="true" />}
            >
              {t('save')}
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
