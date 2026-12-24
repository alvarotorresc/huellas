'use client';

// What is near. Nothing is asked of the device until the person says where.
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { forgetArea, rememberArea } from '../../geo/remembered';
import { useArea } from '../../geo/useArea';
import { MapView } from '../../ui/map/MapView';
import { ReportCardSkeleton } from '../../ui/ReportCard';
import { ErrorState, LoadingList } from '../../ui/States';
import { CardList } from '../animal/CardList';
import { markersOfCards } from '../explore/markers';
import { useExplore } from '../explore/useExplore';
import { useMarkerName } from '../explore/useMarkerName';
import { LocationButton } from '../places/LocationButton';
import { PlaceSearch } from '../places/PlaceSearch';
import { useRoutes } from '../shell/routes';
import { useMedia, WIDE_SCREEN } from '../shell/useMedia';
import { useErrorText } from '../shell/useErrorText';
import styles from './Home.module.css';

const RADIUS_KM = 10;
const SHOWN = 4;
/** The whole country, for the map of whoever has not said where. */
const SPAIN = { center: { lat: 40.1, lng: -3.6 }, zoom: 5 };

export function NearbySection() {
  const t = useTranslations('home');
  const explore = useTranslations('explore');
  const routes = useRoutes();
  const router = useRouter();
  const errorText = useErrorText();
  const markerName = useMarkerName();
  const wide = useMedia(WIDE_SCREEN);
  const area = useArea();
  const found = useExplore(area ? { lat: area.lat, lng: area.lng, radiusKm: RADIUS_KM } : null);
  const cards = area ? (found.cards ?? []).slice(0, SHOWN) : [];

  let body;
  if (area === undefined) {
    // What is served, and what a first visit reads: it must not wait for scripts.
    body = (
      <div className={styles.ask}>
        <p>{t('askBody')}</p>
        <ReportCardSkeleton />
      </div>
    );
  } else if (area === null) {
    body = (
      <div className={styles.ask}>
        <p>{t('askBody')}</p>
        <LocationButton onLocated={(point) => rememberArea(point)} />
        <PlaceSearch
          onPick={({ lat, lng, areaLabel, label }) =>
            rememberArea({ lat, lng, label: areaLabel ?? label })
          }
        />
      </div>
    );
  } else if (found.error) {
    body = (
      <ErrorState
        title={t('errorTitle')}
        body={errorText(found.error)}
        retryLabel={explore('retry')}
        onRetry={found.retry}
      />
    );
  } else if (!found.cards) {
    body = <LoadingList message={t('loading')} count={2} />;
  } else if (cards.length === 0) {
    body = (
      <div className={styles.ask}>
        <h3>{t('emptyTitle')}</h3>
        <p>{t('emptyBody')}</p>
      </div>
    );
  } else {
    body = <CardList cards={cards} />;
  }

  return (
    <div className={styles.nearby}>
      <section aria-labelledby="nearby-title">
        <div className={styles.nearbyHead}>
          <h2 id="nearby-title">
            {area?.label ? t('nearPlace', { place: area.label }) : t('nearTitle')}
          </h2>
          <Link href={routes.explore} className={styles.textLink}>
            {t('seeMap')}
          </Link>
        </div>
        {body}
        {area && (
          <button type="button" className={styles.change} onClick={forgetArea}>
            {t('change')}
          </button>
        )}
      </section>
      {wide && area !== undefined && (
        <div className={styles.map}>
          <MapView
            key={area ? `${area.lat},${area.lng}` : 'spain'}
            label={t('nearMap')}
            items={markersOfCards(cards, markerName)}
            center={area ?? SPAIN.center}
            zoom={area ? 13 : SPAIN.zoom}
            onSelect={(id) => {
              const card = cards.find((c) => (c.type === 'LOST' ? c.code : c.sightingId) === id);
              if (!card) return;
              router.push(
                card.type === 'LOST'
                  ? routes.report(card.code)
                  : routes.exploreSighting(card.sightingId),
              );
            }}
          />
        </div>
      )}
    </div>
  );
}
