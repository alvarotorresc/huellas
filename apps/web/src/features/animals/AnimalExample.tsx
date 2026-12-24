'use client';

// A finished profile, and what its button is for.
import { HouseLine, Megaphone } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '../../ui/Button';
import { Photo } from '../../ui/Photo';
import { EXAMPLE_PHOTOS } from '../account/examples';
import { Traits } from '../animal/Traits';
import styles from './Animals.module.css';

export function AnimalExample() {
  const t = useTranslations('animals');
  const example = useTranslations('animals.example');
  const [pressed, setPressed] = useState(false);

  return (
    <div className={styles.profile}>
      <Photo {...EXAMPLE_PHOTOS.toby} alt="" className={styles.portrait} />
      <div className={styles.about}>
        <h3 className={styles.exampleName}>Toby</h3>
        <p className={styles.home}>
          <HouseLine weight="bold" aria-hidden="true" />
          {t('atHome')}
        </p>
        <Traits
          rows={(['what', 'marks', 'chip'] as const).map((key) => ({
            label: example(key),
            value: example(`${key}Value`),
          }))}
        />
        <Button
          icon={<Megaphone weight="bold" aria-hidden="true" />}
          onClick={() => setPressed(true)}
        >
          {t('lost')}
        </Button>
        <p role="status" className={styles.hint}>
          {example(pressed ? 'pressed' : 'lost')}
        </p>
      </div>
    </div>
  );
}
