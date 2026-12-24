'use client';

import type { ListedShelterAnimal } from '@huellas/shared';
import { Cat, Dog } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { ChipGroup } from '../../ui/ChipGroup';
import { useHydrated } from '../shell/useHydrated';
import { AdoptionCard } from './AdoptionCard';
import { animalAnchor } from './anchors';
import styles from './Shelters.module.css';

type Shown = 'all' | 'DOG' | 'CAT';

interface Props {
  animals: ListedShelterAnimal[];
  title: string;
  titleId: string;
}

/** The animals that wait for a home, by species when there are of both. */
export function AdoptionList({ animals, title, titleId }: Props) {
  const t = useTranslations('shelters');
  const ready = useHydrated();
  const [shown, setShown] = useState<Shown>('all');
  const dogs = animals.filter((animal) => animal.species === 'DOG').length;
  const cats = animals.length - dogs;

  return (
    <>
      <div className={styles.titled}>
        <h2 id={titleId} tabIndex={-1}>
          {title}
        </h2>
        {ready && dogs > 0 && cats > 0 && (
          <ChipGroup<Shown>
            label={t('filter')}
            value={shown}
            onChange={setShown}
            options={[
              { value: 'all', label: t('filterAll', { count: animals.length }) },
              {
                value: 'DOG',
                label: t('filterDogs', { count: dogs }),
                icon: <Dog weight="bold" />,
              },
              {
                value: 'CAT',
                label: t('filterCats', { count: cats }),
                icon: <Cat weight="bold" />,
              },
            ]}
          />
        )}
      </div>
      <ul className={styles.animals}>
        {animals
          .filter((animal) => shown === 'all' || animal.species === shown)
          .map((animal) => (
            <li key={animal.code} id={animalAnchor(animal.code)}>
              <AdoptionCard animal={animal} listed />
            </li>
          ))}
      </ul>
    </>
  );
}
