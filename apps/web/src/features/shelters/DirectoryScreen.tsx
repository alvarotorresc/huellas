'use client';

// Every verified shelter, on a list and on a map: the nearest first once a place is
// known, and by name while it is being written.
import { MATCHING_TEXTS } from '@huellas/shared';
import type { LatLng, ShelterCard } from '@huellas/shared';
import { Clock, HouseLine, MapPin, SealCheck } from '@phosphor-icons/react/dist/ssr';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useMemo, useState } from 'react';
import { shelterDirectory } from '../../api/directory';
import { rememberArea } from '../../geo/remembered';
import type { Area } from '../../geo/remembered';
import { useArea } from '../../geo/useArea';
import { Button, ButtonLink } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { IconTile } from '../../ui/IconTile';
import { SPAIN_BOUNDS } from '../../ui/map/geometry';
import { NumberedSteps } from '../../ui/NumberedSteps';
import { PageHead } from '../../ui/PageHead';
import { Section } from '../../ui/Section';
import { EmptyState, ErrorState, LoadingList } from '../../ui/States';
import { LocationButton } from '../places/LocationButton';
import { PlaceMap } from '../places/PlaceMap';
import { PlaceSearch } from '../places/PlaceSearch';
import { useRoutes } from '../shell/routes';
import { Shell } from '../shell/Shell';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';
import styles from './Shelters.module.css';

/** The list is by distance, so without a place it is read from the middle of Spain. */
const MIDDLE: LatLng = { lat: 40.1, lng: -3.6 };
/** Read one after another, so that a name is looked for among all of them. */
const MOST_PAGES = 10;
const NEAR_ZOOM = 9;

/** Without accents or capitals, as somebody in a hurry writes. */
const plain = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es').trim();

export function DirectoryScreen() {
  const t = useTranslations('shelters');
  const routes = useRoutes();
  const area = useArea();
  const [everywhere, setEverywhere] = useState(false);
  const [text, setText] = useState('');
  const near = everywhere ? null : area;

  const choose = (next: Area) => {
    rememberArea(next);
    setEverywhere(false);
  };

  return (
    <Shell current="shelters">
      <PageHead title={t('title')}>{t('why')}</PageHead>
      <div className={styles.directory}>
        <div className={styles.search}>
          <PlaceSearch
            label={t('search')}
            placeholder={t('searchPlaceholder')}
            onText={setText}
            onPick={({ lat, lng, areaLabel, label }) =>
              choose({ lat, lng, label: areaLabel ?? label })
            }
          />
          <LocationButton variant="secondary" onLocated={choose} />
          <p className={styles.small}>{t('private')}</p>
        </div>
        {/* Until the browser says which place it remembers, nothing is asked for. */}
        {near !== undefined && (
          <Results near={near} text={text} onEverywhere={() => setEverywhere(true)} />
        )}
      </div>

      <Section surface="tint">
        <div className={styles.explained}>
          <div className={styles.means}>
            <h2>
              <SealCheck weight="fill" aria-hidden="true" />
              {t('meansTitle')}
            </h2>
            <p>{t('meansWho')}</p>
            <p>{t('meansEnd')}</p>
          </div>
          <Card className={styles.own}>
            <h2>{t('ownTitle')}</h2>
            <NumberedSteps
              steps={[
                { title: t('ownSteps.enter') },
                { title: t('ownSteps.fill') },
                { title: t('ownSteps.review') },
              ]}
            />
            <div className={styles.row}>
              <ButtonLink inline href={routes.panel}>
                {t('own')}
              </ButtonLink>
              <Link href={routes.guide('shelters')}>{t('ownGuide')}</Link>
            </div>
          </Card>
        </div>
      </Section>
    </Shell>
  );
}

function Results({
  near: wanted,
  text,
  onEverywhere,
}: {
  near: Area | null;
  text: string;
  onEverywhere: () => void;
}) {
  const t = useTranslations('shelters');
  const routes = useRoutes();
  const router = useRouter();
  const errorText = useErrorText();
  const load = useCallback(
    async (signal: AbortSignal) => {
      const cards: ShelterCard[] = [];
      let cursor: string | null | undefined;
      for (let page = 0; page < MOST_PAGES && cursor !== null; page += 1) {
        const { data, meta } = await shelterDirectory(wanted ?? MIDDLE, cursor, signal);
        cards.push(...data);
        cursor = meta?.nextCursor ?? null;
      }
      return { near: wanted, cards, more: cursor !== null };
    },
    [wanted],
  );
  const { data, error, reload } = useLoad(load);
  const cards = useMemo(() => {
    const written = plain(text);
    return (data?.cards ?? []).filter(({ name, address }) =>
      plain(`${name} ${address}`).includes(written),
    );
  }, [data, text]);
  const items = useMemo(
    () =>
      cards.map(({ id, name, location }) => ({
        id,
        name,
        point: location,
        status: 'shelter' as const,
      })),
    [cards],
  );

  if (!data) {
    return error === undefined ? (
      <LoadingList message={t('searching')} count={2} />
    ) : (
      <ErrorState
        title={t('directoryFailed')}
        body={errorText(error)}
        retryLabel={t('retry')}
        onRetry={reload}
      />
    );
  }
  if (data.cards.length === 0) {
    return <EmptyState title={t('noneTitle')} body={t('noneBody')} companion />;
  }

  // While another place is asked for, what is on screen is still about the last one.
  const { near } = data;
  const which = text
    ? t('named', { text })
    : !near
      ? t('inSpain')
      : near.label
        ? t('near', { place: near.label })
        : t('nearYou');

  return (
    <>
      <div className={styles.count}>
        <p role="status">
          {cards.length > 0 ? (
            <>
              <strong>
                {t(data.more && !text ? 'moreThan' : 'found', { count: cards.length })}
              </strong>
              {near && !text ? ', ' : ' '}
              {which}
            </>
          ) : (
            t('noneNamed', { text })
          )}
        </p>
        {near && (
          <Button inline small variant="text" onClick={onEverywhere}>
            {t('everywhere')}
          </Button>
        )}
      </div>
      <div className={styles.results}>
        <ul className={styles.cards}>
          {cards.map((shelter) => (
            <li key={shelter.id}>
              <DirectoryCard shelter={shelter} distance={near !== null} />
            </li>
          ))}
        </ul>
        <PlaceMap
          className={styles.map}
          label={t('mapLabel')}
          items={items}
          center={near ?? MIDDLE}
          zoom={near ? NEAR_ZOOM : 5}
          focus={
            near
              ? { key: `${near.lat},${near.lng}`, center: near, zoom: NEAR_ZOOM }
              : { key: 'spain', bounds: SPAIN_BOUNDS }
          }
          onSelect={(id) => router.push(routes.shelter(id))}
        />
      </div>
    </>
  );
}

function DirectoryCard({ shelter, distance }: { shelter: ShelterCard; distance: boolean }) {
  const t = useTranslations('shelters');
  const locale = useLocale();
  const routes = useRoutes();

  return (
    <Link href={routes.shelter(shelter.id)} className={styles.card}>
      <IconTile icon={HouseLine} tone="blue" />
      <span className={styles.words}>
        <span className={styles.name}>{shelter.name}</span>
        <span className={styles.verified}>
          <SealCheck weight="fill" aria-hidden="true" />
          {t('verified', { kind: shelter.kind })}
        </span>
        {shelter.description && <span className={styles.brief}>{shelter.description}</span>}
        <span className={styles.hint}>
          <MapPin weight="bold" aria-hidden="true" />
          <span>
            {shelter.address}
            {distance && (
              <span className={styles.away}>
                {MATCHING_TEXTS[locale].distance[shelter.distanceBand]}
              </span>
            )}
          </span>
        </span>
        {shelter.openingHours && (
          <span className={styles.hint}>
            <Clock weight="bold" aria-hidden="true" />
            <span>{shelter.openingHours}</span>
          </span>
        )}
      </span>
    </Link>
  );
}
