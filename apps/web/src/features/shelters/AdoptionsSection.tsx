'use client';

// The animals waiting for a home anywhere in Spain, on the page of the shelters.
// Each one leads to the shelter that offers it.
import type { AdoptionCard, Species } from '@huellas/shared';
import { Cat, Dog } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { adoptions } from '../../api/directory';
import { Button } from '../../ui/Button';
import { ChipGroup } from '../../ui/ChipGroup';
import { Photo } from '../../ui/Photo';
import { Section } from '../../ui/Section';
import { ErrorState, LoadingList } from '../../ui/States';
import { useAnimalText } from '../animal/describe';
import { headFirst } from '../animal/photo';
import { useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';
import { useHydrated } from '../shell/useHydrated';
import { useLoad } from '../shell/useLoad';
import { useAgeText } from './age';
import { animalAnchor } from './anchors';
import styles from './Shelters.module.css';
import { useHashTarget } from './useHashTarget';
import { useMore } from './useMore';

/** The part of the address that leads here, from the foot of every page. */
export const ADOPTION_ANCHOR = 'adoption';

type Shown = 'all' | 'DOG' | 'CAT';

const speciesOf = (shown: Shown): Species | undefined => (shown === 'all' ? undefined : shown);

/** `settled` is whether what stands above has taken its place. */
export function AdoptionsSection({ settled }: { settled: boolean }) {
  const t = useTranslations('shelters');
  const errorText = useErrorText();
  const ready = useHydrated();
  const [shown, setShown] = useState<Shown>('all');

  const read = useCallback(
    async (cursor?: string, signal?: AbortSignal) => {
      const { data, meta } = await adoptions({ species: speciesOf(shown), cursor }, signal);
      return { shown, items: data, cursor: meta?.nextCursor ?? null };
    },
    [shown],
  );
  const load = useCallback((signal: AbortSignal) => read(undefined, signal), [read]);
  const { data, error, reload } = useLoad(load);
  // While another kind is asked for, what is on screen stays.
  const list = useMore<AdoptionCard>(data?.shown ?? shown, data, read, ({ code }) => code);
  useHashTarget(ADOPTION_ANCHOR, settled && data !== undefined);

  return (
    <Section surface="tint" id={ADOPTION_ANCHOR} labelledBy="adoption-title">
      <div className={styles.titled}>
        <div>
          <h2 id="adoption-title" tabIndex={-1}>
            {t('everyAdoption')}
          </h2>
          <p className={styles.muted}>{t('everyAdoptionLead')}</p>
        </div>
        {ready && (
          <ChipGroup<Shown>
            label={t('filter')}
            value={shown}
            onChange={setShown}
            options={[
              { value: 'all', label: t('speciesAll') },
              { value: 'DOG', label: t('speciesDogs'), icon: <Dog weight="bold" /> },
              { value: 'CAT', label: t('speciesCats'), icon: <Cat weight="bold" /> },
            ]}
          />
        )}
      </div>

      {!data ? (
        error === undefined ? (
          <LoadingList message={t('loadingAdoptions')} count={2} />
        ) : (
          <ErrorState
            title={t('adoptionsFailed')}
            body={errorText(error)}
            retryLabel={t('retry')}
            onRetry={reload}
          />
        )
      ) : list.items.length === 0 ? (
        <p role="status">{t('noneToAdopt', { species: data.shown })}</p>
      ) : (
        <ul className={styles.tiles}>
          {list.items.map((animal) => (
            <li key={animal.code}>
              <Tile animal={animal} />
            </li>
          ))}
        </ul>
      )}

      {data && error !== undefined && (
        <p role="alert" className={styles.error}>
          {errorText(error)}
        </p>
      )}
      {list.error !== undefined && (
        <p role="alert" className={styles.error}>
          {errorText(list.error)}
        </p>
      )}
      {list.hasMore && (
        <p className={styles.further}>
          <Button inline variant="secondary" loading={list.busy} onClick={list.load}>
            {t('moreAdoptions')}
          </Button>
        </p>
      )}
    </Section>
  );
}

function Tile({ animal }: { animal: AdoptionCard }) {
  const t = useTranslations('adoption');
  const routes = useRoutes();
  const text = useAnimalText();
  const age = useAgeText();
  const Silhouette = animal.species === 'CAT' ? Cat : Dog;

  return (
    <Link
      href={`${routes.shelter(animal.shelter.id)}#${animalAnchor(animal.code)}`}
      className={styles.tile}
    >
      {animal.photo ? (
        <Photo {...headFirst(animal.photo)} alt="" className={styles.face} />
      ) : (
        <span className={`${styles.face} ${styles.unpictured}`}>
          <Silhouette weight="fill" aria-hidden="true" />
        </span>
      )}
      <span className={styles.name}>{animal.name ?? text.noun(animal)}</span>
      <span className={styles.about2}>
        {text.summary(animal)}
        {animal.approxAgeMonths !== null && `. ${age(animal.approxAgeMonths)}`}
      </span>
      <span className={styles.about2}>{animal.shelter.name}</span>
      {animal.status === 'ADOPTION_RESERVED' && (
        <span className={styles.reserved}>{t('reserved')}</span>
      )}
    </Link>
  );
}
