'use client';

// The verified shelters around a place, nearest first.
import { MATCHING_TEXTS } from '@huellas/shared';
import type { ShelterCard } from '@huellas/shared';
import { MapPin, SealCheck } from '@phosphor-icons/react/dist/ssr';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { shelterDirectory } from '../../api/directory';
import { rememberArea } from '../../geo/remembered';
import type { Area } from '../../geo/remembered';
import { useArea } from '../../geo/useArea';
import { Block, Question } from '../../ui/Block';
import { Button } from '../../ui/Button';
import { ErrorState, LoadingList } from '../../ui/States';
import { LocationButton } from '../places/LocationButton';
import { PlaceSearch } from '../places/PlaceSearch';
import { useRoutes } from '../shell/routes';
import { Shell } from '../shell/Shell';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';
import styles from './Shelters.module.css';

export function DirectoryScreen() {
  const t = useTranslations('shelters');
  const routes = useRoutes();
  const area = useArea();
  const [searching, setSearching] = useState(false);

  const choose = (next: Area) => {
    rememberArea(next);
    setSearching(false);
  };

  return (
    <Shell current="shelters">
      <Block className={styles.header}>
        <Question title={t('title')}>{t('why')}</Question>
      </Block>
      <div className={styles.body}>
        {area && !searching && (
          <div className={styles.near}>
            <p>{area.label ? t('near', { place: area.label }) : t('nearYou')}</p>
            <button type="button" className={styles.change} onClick={() => setSearching(true)}>
              {t('change')}
            </button>
          </div>
        )}
        {area !== undefined && (!area || searching) && (
          <>
            {!area && <p>{t('where')}</p>}
            <LocationButton onLocated={choose} />
            <PlaceSearch
              onPick={({ lat, lng, areaLabel, label }) =>
                choose({ lat, lng, label: areaLabel ?? label })
              }
            />
          </>
        )}
        {area && <Results area={area} />}
        <p className={styles.own}>
          <Link href={routes.panel}>{t('own')}</Link>
        </p>
      </div>
    </Shell>
  );
}

function Results({ area }: { area: Area }) {
  const t = useTranslations('shelters');
  const errorText = useErrorText();
  const load = useCallback(
    (signal: AbortSignal) => shelterDirectory(area, undefined, signal),
    [area],
  );
  const first = useLoad(load);
  const [more, setMore] = useState<{ cards: ShelterCard[]; cursor: string | null }>();
  const [loadingMore, setLoadingMore] = useState(false);

  if (!first.data) {
    return first.error === undefined ? (
      <LoadingList message={t('searching')} count={2} />
    ) : (
      <ErrorState
        title={t('directoryFailed')}
        body={errorText(first.error)}
        retryLabel={t('retry')}
        onRetry={first.reload}
      />
    );
  }

  const cards = [...first.data.data, ...(more?.cards ?? [])];
  const cursor = more ? more.cursor : (first.data.meta?.nextCursor ?? null);
  if (cards.length === 0) return <p>{t('none')}</p>;

  const next = async () => {
    setLoadingMore(true);
    try {
      const page = await shelterDirectory(area, cursor!);
      setMore({
        cards: [...(more?.cards ?? []), ...page.data],
        cursor: page.meta?.nextCursor ?? null,
      });
    } catch {
      // The button stays, to press again.
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <>
      <ul className={styles.directory}>
        {cards.map((shelter) => (
          <li key={shelter.id}>
            <Card shelter={shelter} />
          </li>
        ))}
      </ul>
      {cursor && (
        <Button variant="secondary" loading={loadingMore} onClick={() => void next()}>
          {t('more')}
        </Button>
      )}
    </>
  );
}

function Card({ shelter }: { shelter: ShelterCard }) {
  const t = useTranslations('shelters');
  const locale = useLocale();
  const routes = useRoutes();

  return (
    <Link href={routes.shelter(shelter.id)} className={styles.card}>
      <span className={styles.name}>{shelter.name}</span>
      <span className={styles.verified}>
        <SealCheck weight="fill" aria-hidden="true" />
        {t(`kind.${shelter.kind}`)}
      </span>
      <span className={styles.hint}>
        <MapPin weight="bold" aria-hidden="true" />
        <span>
          {shelter.address}
          <span className={styles.away}>
            {MATCHING_TEXTS[locale].distance[shelter.distanceBand]}
          </span>
        </span>
      </span>
    </Link>
  );
}
