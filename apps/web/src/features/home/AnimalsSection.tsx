'use client';

// The animals that are missing: those of the whole country until somebody says where.
// Nothing is asked of the device before that, and nothing here is invented.
import { appConfig, formatCode, MAP_POINT_LIMIT, parseCode } from '@huellas/shared';
import type { ExploreCard, MapPoint } from '@huellas/shared';
import { MapTrifold } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';
import { mapPoints } from '../../api/public';
import { forgetArea, rememberArea } from '../../geo/remembered';
import { useArea } from '../../geo/useArea';
import { Button } from '../../ui/Button';
import { SPAIN_BOUNDS } from '../../ui/map/geometry';
import { MapView } from '../../ui/map/MapView';
import { Section } from '../../ui/Section';
import { Skeleton } from '../../ui/Skeleton';
import { ErrorState } from '../../ui/States';
import { STATUS_ICONS } from '../../ui/StatusTag';
import { CardList } from '../animal/CardList';
import { SPAIN_VIEW } from '../explore/bounds';
import { markersOf, markersOfCards } from '../explore/markers';
import { useExplore } from '../explore/useExplore';
import { useMarkerName } from '../explore/useMarkerName';
import { useOpenCode } from '../places/CodeForm';
import { LocationButton } from '../places/LocationButton';
import { PlaceSearch } from '../places/PlaceSearch';
import { useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';
import { useMedia, WIDE_SCREEN } from '../shell/useMedia';
import styles from './Animals.module.css';
import { useNear } from './useNear';

const SHOWN = 8;
const NEAR = { radiusKm: 10, zoom: 12.5 };
/** The widest circle the list answers, in the middle of the country. */
const COUNTRY = { ...SPAIN_VIEW.center, radiusKm: 500 };
/** Nearer than this the whole country is not in sight, and there is a way back to it. */
const COUNTRY_ZOOM = 6.5;
/** The peninsula and both archipelagos. */
const COUNTRY_BOX = { west: -18.3, south: 27.5, east: 4.6, north: 44 };

const KINDS = [
  { type: 'LOST', status: 'lost' },
  { type: 'IN_CUSTODY', status: 'inCustody' },
  { type: 'SEEN', status: 'seen' },
] as const;
type Kind = ExploreCard['type'];

/** The code of a poster, with its prefix or what is neither a town nor a postcode. */
const CODE = new RegExp(`^${appConfig.codePrefix}-|^(?=.*\\d)(?=.*[a-z])[0-9a-z]{5}$`, 'i');
const written = (text: string) => {
  const code = parseCode(text, appConfig.codePrefix);
  return code ? formatCode(code, appConfig.codePrefix) : text;
};

export function AnimalsSection() {
  const t = useTranslations('home');
  const explore = useTranslations('explore');
  const routes = useRoutes();
  const router = useRouter();
  const errorText = useErrorText();
  const markerName = useMarkerName();
  const wide = useMedia(WIDE_SCREEN);
  const { ref, near } = useNear<HTMLDivElement>();
  const code = useOpenCode();
  const area = useArea();
  const [close, setClose] = useState(false);
  const [kinds, setKinds] = useState<ReadonlySet<Kind>>(() => new Set(KINDS.map((k) => k.type)));

  // One kind alone is asked for by name; with several, one page has enough of each.
  const only = kinds.size === 1 ? KINDS.find(({ type }) => kinds.has(type))! : undefined;
  const type =
    only && ({ LOST: 'lost', SEEN: 'seen', IN_CUSTODY: 'in_custody' } as const)[only.type];
  const found = useExplore(
    near && area !== undefined
      ? {
          ...(area ? { lat: area.lat, lng: area.lng, radiusKm: NEAR.radiusKm } : COUNTRY),
          type,
        }
      : null,
  );
  const listed = found.cards !== undefined;
  const load = useCallback((signal: AbortSignal) => mapPoints(COUNTRY_BOX, { signal }), []);
  // After the list, and only for the map of the country.
  const everywhere = useLoad(listed && area === null ? load : null).data;

  const wanted = <Item extends { type: Kind }>(items: readonly Item[]) =>
    items.filter((item) => kinds.has(item.type));
  const all = found.cards ?? [];
  const cards = wanted(all).slice(0, SHOWN);
  const points: readonly MapPoint[] = everywhere ?? [];
  const items =
    area === null && everywhere
      ? markersOf(wanted(points), all, markerName)
      : markersOfCards(wanted(all), markerName);

  const open = (id: string) => {
    const lost = items.find((item) => item.id === id)?.status === 'lost';
    router.push(lost ? routes.report(id) : routes.exploreSighting(id));
  };
  const toggle = (kind: Kind) =>
    setKinds((old) => {
      const next = new Set(old);
      if (!next.delete(kind)) next.add(kind);
      return next;
    });

  // Only a figure that is the whole of it is worth writing.
  const complete = area === null && everywhere && everywhere.length < MAP_POINT_LIMIT;

  let list;
  if (found.error) {
    list = (
      <ErrorState
        title={t('errorTitle')}
        body={errorText(found.error)}
        retryLabel={explore('retry')}
        onRetry={found.retry}
      />
    );
  } else if (!listed || (cards.length === 0 && found.loading)) {
    list = (
      <>
        <p className="visually-hidden" role="status">
          {near && t('loading')}
        </p>
        <div className={styles.waiting} aria-hidden="true">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} />
          ))}
        </div>
      </>
    );
  } else if (cards.length === 0) {
    list =
      all.length > 0 || kinds.size < KINDS.length ? (
        <p className={styles.none}>{t('noneOfThese')}</p>
      ) : (
        <div className={styles.none}>
          <h3>{t('emptyTitle')}</h3>
          {/* The list does not reach the islands furthest away: the map does. */}
          <p>{t(area ? 'emptyBody' : points.length > 0 ? 'onlyOnMap' : 'emptyEverywhere')}</p>
        </div>
      );
  } else {
    list = <CardList cards={cards} grid distances={Boolean(area)} />;
  }

  return (
    <Section className={styles.section} labelledBy="animals-title">
      <h2 id="animals-title">
        {area
          ? area.label
            ? t('nearPlace', { place: area.label })
            : t('nearYou')
          : t('nearTitle')}
      </h2>
      <p className={styles.under}>{t('nearLead')}</p>
      <div ref={ref} className={styles.animals}>
        <div className={styles.look}>
          <div className={styles.map}>
            <MapView
              spain={close}
              // Under a thumb the page scrolls, and the big map is one tap away.
              still={!wide}
              hold={!listed && !found.error}
              label={t('mapLabel')}
              items={items}
              center={area ?? SPAIN_VIEW.center}
              zoom={area ? NEAR.zoom : SPAIN_VIEW.zoom}
              focus={
                area
                  ? { key: `${area.lat},${area.lng}`, center: area, zoom: NEAR.zoom }
                  : { key: 'spain', bounds: SPAIN_BOUNDS }
              }
              onView={({ zoom }) => setClose(zoom > COUNTRY_ZOOM)}
              onSelect={open}
            />
          </div>
          <div className={styles.side}>
            <h3 id="kinds-title">{t('mapTitle')}</h3>
            <div className={styles.kinds} role="group" aria-labelledby="kinds-title">
              {KINDS.map(({ type: kind, status }) => {
                const Icon = STATUS_ICONS[status];
                return (
                  <label key={kind} data-status={status}>
                    <input
                      type="checkbox"
                      className="visually-hidden"
                      checked={kinds.has(kind)}
                      onChange={() => toggle(kind)}
                    />
                    <span className={styles.kind}>
                      <Icon weight="bold" aria-hidden="true" />
                      <span>
                        <b>
                          {t(`kinds.${status}.name`)}
                          {complete && ` (${points.filter((p) => p.type === kind).length})`}
                        </b>
                        <small>{t(`kinds.${status}.detail`)}</small>
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
            <div className={styles.where}>
              <PlaceSearch
                label={t('search')}
                placeholder={t('searchPlaceholder')}
                onPick={({ lat, lng, areaLabel, label }) =>
                  rememberArea({ lat, lng, label: areaLabel ?? label })
                }
                intercept={(text) =>
                  CODE.test(text) ? (
                    <div className={styles.code}>
                      <Button
                        variant="secondary"
                        loading={code.opening}
                        onClick={() => void code.open(text)}
                      >
                        {explore('openCode', { code: written(text) })}
                      </Button>
                      <p role="alert">{code.problem}</p>
                    </div>
                  ) : null
                }
                onEnter={(text) => void code.open(text)}
              />
              {area ? (
                <Button variant="secondary" onClick={forgetArea}>
                  {t('everywhere')}
                </Button>
              ) : (
                <>
                  <LocationButton variant="secondary" onLocated={(point) => rememberArea(point)} />
                  <p className={styles.promise}>{t('askBody')}</p>
                </>
              )}
            </div>
            <Link href={routes.explore} className={styles.bigMap}>
              <MapTrifold weight="bold" aria-hidden="true" />
              {t('openMap')}
            </Link>
          </div>
        </div>
        <div className={styles.cards}>{list}</div>
      </div>
    </Section>
  );
}
