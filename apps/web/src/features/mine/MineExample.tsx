'use client';

// How the sightings of a report look, with the same three answers. It is all
// invented, and touching it sends nothing.
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '../../ui/Button';
import type { Decision } from '../../ui/DecisionButtons';
import { Photo } from '../../ui/Photo';
import { StatusTag } from '../../ui/StatusTag';
import { EXAMPLE_PHOTOS } from '../account/examples';
import styles from './MineExample.module.css';

const SIGHTINGS = [
  { key: 'held', score: 100, photo: EXAMPLE_PHOTOS.tobyFound },
  { key: 'seen', score: 85, photo: EXAMPLE_PHOTOS.tobySeen },
  { key: 'other', score: 35, photo: EXAMPLE_PHOTOS.nala },
] as const;

const ANSWERS = [
  ['accepted', 'accept'],
  ['rejected', 'reject'],
  ['unsure', 'unsure'],
] as const;

export function MineExample() {
  const t = useTranslations('mine.example');

  return (
    <div className={styles.report}>
      <div className={styles.who}>
        <Photo {...EXAMPLE_PHOTOS.toby} alt="" className={styles.face} />
        <div>
          <StatusTag status="lost" />
          <p className={styles.name}>Toby</p>
          <p className={styles.muted}>{t('published')}</p>
        </div>
      </div>
      <ul>
        {SIGHTINGS.map(({ key, score, photo }) => (
          <li key={key}>
            <Photo {...photo} alt="" className={styles.photo} />
            <div>
              <p className={styles.where}>{t(key)}</p>
              <p className={styles.muted}>{t(`${key}When`)}</p>
              <p className={styles.why}>
                <strong>{score} %</strong> {t(`${key}Why`)}
              </p>
              <Answers />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Answers() {
  const t = useTranslations('mine.example');
  const words = useTranslations('decision');
  const [answer, setAnswer] = useState<Decision>();

  return (
    <>
      <div className={styles.answers} role="group" aria-label={words('group', { name: 'Toby' })}>
        {ANSWERS.map(([decision, word]) => (
          <Button
            key={decision}
            inline
            small
            variant="secondary"
            aria-pressed={answer === decision}
            onClick={() => setAnswer(answer === decision ? undefined : decision)}
          >
            {words(word, { name: 'Toby' })}
          </Button>
        ))}
      </div>
      <p role="status" className={styles.result}>
        {answer && t(answer)}
      </p>
    </>
  );
}
