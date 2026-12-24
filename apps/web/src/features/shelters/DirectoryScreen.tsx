'use client';

// Every verified shelter, on a list and on a map: the nearest first once a place is
// known, and by name or address while it is being written. Below, the animals they
// have in adoption.
import { MATCHING_TEXTS, SHELTER_PIN_LIMIT } from '@huellas/shared';
import type { LatLng, ShelterCard } from '@huellas/shared';
import { MapPin, PawPrint, SealCheck } from '@phosphor-icons/react/dist/ssr';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { shelterDirectory, shelterPins } from '../../api/directory';
import { rememberArea } from '../../geo/remembered';
import type { Area } from '../../geo/remembered';
import { useArea } from '../../geo/useArea';
import { Button, ButtonLink } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { SPAIN_BOUNDS } from '../../ui/map/geometry';
import { NumberedSteps } from '../../ui/NumberedSteps';
import { PackCharacter } from '../../ui/pack/PackCharacter';
import { PageHead } from '../../ui/PageHead';
import { Photo } from '../../ui/Photo';
import { Section } from '../../ui/Section';
import { EmptyState, ErrorState, LoadingList } from '../../ui/States';
import { headFirst } from '../animal/photo';
import { LocationButton } from '../places/LocationButton';
import { PlaceMap } from '../places/PlaceMap';
import { PlaceSearch } from '../places/PlaceSearch';
import { useRoutes } from '../shell/routes';
import { Shell } from '../shell/Shell';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';
import { AdoptionsSection } from './AdoptionsSection';
import styles from './Shelters.module.css';
import { useMore } from './useMore';

/** The list is by distance, so without a place it is read from the middle of Spain. */
const MIDDLE: LatLng = { lat: 40.1, lng: -3.6 };
const NEAR_ZOOM = 9;
/** How long after the last letter what is written is looked for. */
const PAUSE_MS = 300;

export function DirectoryScreen() {
  const t = useTranslations('shelters');
  const routes = useRoutes();
  const area = useArea();
  const [everywhere, setEverywhere] = useState(false);
  const [text, setText] = useState('');
  const near = everywhere ? null : area;
  const written = useSettled(text);
  const [listed, setListed] = useState(false);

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
          <Results
            near={near}
            text={written}
            onEverywhere={() => setEverywhere(true)}
            onListed={setListed}
          />
        )}
      </div>

      <AdoptionsSection settled={listed} />

      <Section>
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

/** What is written, once whoever writes it stops for a moment. */
function useSettled(text: string): string {
  const [settled, setSettled] = useState(text);

  useEffect(() => {
    const timer = setTimeout(() => setSettled(text), text ? PAUSE_MS : 0);
    return () => clearTimeout(timer);
  }, [text]);

  return settled;
}

function Results({
  near: wanted,
  text,
  onEverywhere,
  onListed,
}: {
  near: Area | null;
  text: string;
  onEverywhere: () => void;
  onListed: (listed: boolean) => void;
}) {
  const t = useTranslations('shelters');
  const routes = useRoutes();
  const router = useRouter();
  const errorText = useErrorText();
  const load = useCallback(
    async (signal: AbortSignal) => {
      const [{ data, meta }, pins] = await Promise.all([
        shelterDirectory({ ...(wanted ?? MIDDLE), q: text }, undefined, signal),
        shelterPins(text, signal),
      ]);
      return { near: wanted, text, items: data, cursor: meta?.nextCursor ?? null, pins };
    },
    [wanted, text],
  );
  const { data, error, reload } = useLoad(load);
  const list = useMore<ShelterCard>(
    `${data?.near?.lat},${data?.near?.lng},${data?.text}`,
    data,
    async (cursor) => {
      const point = { ...(data?.near ?? MIDDLE), q: data?.text };
      const next = await shelterDirectory(point, cursor);
      return { items: next.data, cursor: next.meta?.nextCursor ?? null };
    },
    ({ id }) => id,
  );
  const items = useMemo(
    () =>
      (data?.pins ?? []).map(({ id, name, location }) => ({
        id,
        name,
        point: location,
        status: 'shelter' as const,
      })),
    [data],
  );
  const listed = data !== undefined || error !== undefined;
  useEffect(() => onListed(listed), [listed, onListed]);

  // What was on screen stays while something else is asked for, not once it fails.
  const stale = data && (data.near !== wanted || data.text !== text);
  if (!data || (stale && error !== undefined)) {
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
  if (data.pins.length === 0 && !data.text) {
    return <EmptyState title={t('noneTitle')} body={t('noneBody')} companion />;
  }

  // While another place is asked for, what is on screen is still about the last one.
  const { near } = data;
  const count = data.pins.length;
  const which = data.text
    ? t('named', { text: data.text })
    : !near
      ? t('inSpain')
      : near.label
        ? t('near', { place: near.label })
        : t('nearYou');

  return (
    <>
      <div className={styles.count}>
        <p role="status">
          {count > 0 ? (
            <>
              <strong>{t(count === SHELTER_PIN_LIMIT ? 'moreThan' : 'found', { count })}</strong>
              {near && !data.text ? ', ' : ' '}
              {which}
            </>
          ) : (
            t('noneNamed', { text: data.text })
          )}
        </p>
        {near && (
          <Button inline small variant="text" onClick={onEverywhere}>
            {t('everywhere')}
          </Button>
        )}
      </div>
      <div className={styles.results}>
        <div className={styles.listed}>
          <ul className={styles.cards}>
            {list.items.map((shelter) => (
              <li key={shelter.id}>
                <DirectoryCard shelter={shelter} distance={near !== null} />
              </li>
            ))}
          </ul>
          {list.error !== undefined && (
            <p role="alert" className={styles.error}>
              {errorText(list.error)}
            </p>
          )}
          {list.hasMore && (
            <p>
              <Button inline variant="secondary" loading={list.busy} onClick={list.load}>
                {t('moreShelters')}
              </Button>
            </p>
          )}
        </div>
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
  const { adoptionCount, waitingCount, photo } = shelter;
  const counts = [
    adoptionCount > 0 && t('inAdoption', { count: adoptionCount }),
    waitingCount > 0 && t('waitingCount', { count: waitingCount }),
  ].filter((each) => typeof each === 'string');

  return (
    <Link href={routes.shelter(shelter.id)} className={styles.card}>
      {photo ? (
        <Photo {...headFirst(photo)} alt="" className={styles.cover} />
      ) : (
        <span className={`${styles.cover} ${styles.nophoto}`}>
          <PackCharacter character="mongrel" mood="attentive" look={[0.4, 0]} />
        </span>
      )}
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
        <span className={styles.hint}>
          <PawPrint weight="bold" aria-hidden="true" />
          <span>
            {counts.length > 0
              ? new Intl.ListFormat(locale, { type: 'conjunction' }).format(counts)
              : t('nobodyNow')}
          </span>
        </span>
      </span>
    </Link>
  );
}
