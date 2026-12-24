'use client';

// The map and the list of the same thing: what the map shows is what is listed.
import { appConfig, formatCode, parseCode, SPECIES } from '@huellas/shared';
import type { ExploreType, Species } from '@huellas/shared';
import { CaretDown, Cat, Crosshair, Dog } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { mapPoints } from '../../api/public';
import { currentPosition, LocationError } from '../../geo/location';
import { rememberArea, rememberedArea } from '../../geo/remembered';
import type { Area } from '../../geo/remembered';
import { BottomSheet, sheetOffsets } from '../../ui/BottomSheet';
import type { SheetSnap } from '../../ui/BottomSheet';
import { Button, IconButton } from '../../ui/Button';
import { ChipGroup } from '../../ui/ChipGroup';
import { MapView } from '../../ui/map/MapView';
import type { MapFocus, MapViewport } from '../../ui/map/MapView';
import { SPAIN_BOUNDS } from '../../ui/map/geometry';
import { ErrorState, LoadingList, OfflineBanner } from '../../ui/States';
import { STATUS_ICONS } from '../../ui/StatusTag';
import { ToggleChip } from '../../ui/ToggleChip';
import { CardList } from '../animal/CardList';
import { useOpenCode } from '../places/CodeForm';
import { PlaceSearch } from '../places/PlaceSearch';
import { useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';
import { useMedia, useOnline, WIDE_SCREEN } from '../shell/useMedia';
import { boxOf, radiusOf, SPAIN_VIEW, viewportAround, viewportOn, zoomFor } from './bounds';
import { FiltersDialog } from './FiltersDialog';
import styles from './Explore.module.css';
import { ExploreTitle } from './ExploreFrame';
import { Legend } from './Legend';
import { markersOf, markersOfCards, pointKey } from './markers';
import type { Selection } from './SightingDetail';
import { useExplore } from './useExplore';
import { useListFirst } from './useListFirst';
import { useMarkerName } from './useMarkerName';

// What opens from the map is not needed to list anything, so it comes with the map.
const detail = () => import('./SightingDetail');
const Detail = lazy(() => detail().then((module) => ({ default: module.Detail })));

const PAUSE_MS = 350;
const START_ZOOM = 13;
/** Cards in sight with the list at half height, or beside the map. */
const IN_SIGHT = 3;
const RADII = ['view', '1', '5', '25'] as const;
const SINCE = ['any', 'week', 'month'] as const;
/** In the order that the whole web names them. */
const TYPES = ['lost', 'in_custody', 'seen'] as const satisfies readonly ExploreType[];
const TYPE_STATUS = { lost: 'lost', seen: 'seen', in_custody: 'inCustody' } as const;

/** The day a filter starts on, as a date without time. */
export function sinceDate(since: (typeof SINCE)[number], now = Date.now()): string | undefined {
  if (since === 'any') return undefined;
  const days = since === 'week' ? 7 : 31;
  return new Date(now - days * 86_400_000).toISOString().slice(0, 10);
}

interface Place {
  area: Area;
  focus: MapFocus;
}

const placeAt = (area: Area, zoom: number): Place => ({
  area,
  focus: { key: `${area.lat},${area.lng},${zoom}`, center: area, zoom },
});

/**
 * What the map will show around a point, worked out from the size of its box.
 * Where there is no box to measure, a guess of `around` km. `under` is how high
 * the list stands over the map, if it is over it at all.
 */
function viewAt(
  screen: HTMLElement | null,
  area: Area,
  zoom: number,
  around: number,
  under: SheetSnap | null,
): MapViewport {
  const map = screen?.querySelector(`.${styles.map}`);
  if (!map?.clientWidth) return viewportAround(area, around, zoom);
  const { clientWidth: width, clientHeight: height } = map;
  // A list all the way up hides the map: it is not centred above it.
  const covered = under && under !== 'full' ? height - sheetOffsets(height)[under] : 0;
  return viewportOn(area, zoom, { width, height: height - covered });
}

export function ExploreScreen() {
  const t = useTranslations('explore');
  const places = useTranslations('place');
  const sighting = useTranslations('sightingView');
  const errorText = useErrorText();
  const markerName = useMarkerName();
  const params = useSearchParams();
  const wide = useMedia(WIDE_SCREEN);
  const online = useOnline();
  const code = useOpenCode();
  const routes = useRoutes();

  const [type, setType] = useState<ExploreType | undefined>(() =>
    TYPES.find((value) => value === params.get('type')),
  );
  const [species, setSpecies] = useState<Species>();
  const [since, setSince] = useState<(typeof SINCE)[number]>('any');
  const [radius, setRadius] = useState<(typeof RADII)[number]>('view');
  // This screen only renders on the client, so the device can be read at once.
  const [start] = useState(() => (typeof window === 'undefined' ? null : rememberedArea()));
  const [place, setPlace] = useState<Place | null>(() =>
    start ? placeAt(start, START_ZOOM) : null,
  );
  const [view, setView] = useState<MapViewport>(() =>
    start ? viewportAround(start, 3, START_ZOOM) : SPAIN_VIEW,
  );
  const [selection, setSelection] = useState<Selection | null>(() => {
    const id = params.get('sighting');
    return id ? { kind: 'sighting', id } : null;
  });
  const [opensAt] = useState<SheetSnap>(() => (selection ? 'full' : 'half'));
  const [snap, setSnap] = useState(opensAt);
  const [cover, setCover] = useState(0);
  const [locationProblem, setLocationProblem] = useState<string>();
  const screenRef = useRef<HTMLDivElement>(null);

  // Before the list is asked for, so that it asks for what the map will show.
  useLayoutEffect(() => {
    if (!start) return;
    const under = window.matchMedia(WIDE_SCREEN).matches ? null : opensAt;
    setView(viewAt(screenRef.current, start, START_ZOOM, 3, under));
  }, [start, opensAt]);

  const km = radius === 'view' || !place ? null : Number(radius);
  const center = km && place ? place.area : view.center;
  const listed = useExplore(
    {
      lat: Number(center.lat.toFixed(4)),
      lng: Number(center.lng.toFixed(4)),
      radiusKm: km ?? radiusOf(view),
      species,
      type,
      since: sinceDate(since),
    },
    PAUSE_MS,
  );
  const cards = useMemo(() => listed.cards ?? [], [listed.cards]);
  const mapMayStart = useListFirst({
    screenRef,
    answered: listed.cards !== undefined,
    inSight: IN_SIGHT,
  });

  useEffect(() => {
    // Without a connection it is asked for again when it is opened.
    if (mapMayStart) void detail().catch(() => undefined);
  }, [mapMayStart]);

  // The map knows every point of the view; the list only its first page.
  const box = boxOf(view);
  const boxKey = JSON.stringify({ ...box, species, type });
  const filtered = since !== 'any' || km !== null;
  const [points, setPoints] = useState<Awaited<ReturnType<typeof mapPoints>>>([]);
  useEffect(() => {
    if (filtered || !mapMayStart) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      mapPoints(JSON.parse(boxKey) as Parameters<typeof mapPoints>[0], {
        signal: controller.signal,
      }).then(setPoints, () => {
        // The list says what is wrong; the map keeps what it had.
      });
    }, PAUSE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [boxKey, filtered, mapMayStart]);

  const items = filtered ? markersOfCards(cards, markerName) : markersOf(points, cards, markerName);

  const select = (next: Selection | null) => {
    setSelection(next);
    if (next) setSnap('full');
    else setSnap('half');
    const url = new URL(window.location.href);
    if (next?.kind === 'sighting') url.searchParams.set('sighting', next.id);
    else url.searchParams.delete('sighting');
    window.history.replaceState(null, '', url);
  };

  const onMarker = (id: string) => {
    const point = points.find((candidate) => pointKey(candidate) === id);
    const card = cards.find((c) => (c.type === 'LOST' ? c.code : c.sightingId) === id);
    const lost = point ? point.type === 'LOST' : card?.type === 'LOST';
    select(lost ? { kind: 'report', code: id } : { kind: 'sighting', id });
  };

  const goTo = (area: Area, zoom = 13.5) => {
    rememberArea(area);
    setPlace(placeAt(area, zoom));
    setView(viewAt(screenRef.current, area, zoom, 2, wide ? null : 'half'));
    setSelection(null);
    setSnap('half');
  };

  const locate = async () => {
    setLocationProblem(undefined);
    try {
      goTo(await currentPosition());
    } catch (error) {
      setLocationProblem(places(error instanceof LocationError ? error.problem : 'unavailable'));
    }
  };

  const changeRadius = (next: (typeof RADII)[number]) => {
    setRadius(next);
    if (next !== 'view' && place) {
      const zoom = zoomFor(Number(next));
      setPlace(placeAt(place.area, zoom));
    }
  };

  const search = (
    <PlaceSearch
      className={styles.search}
      label={t('search')}
      placeholder={t('searchPlaceholder')}
      onPick={({ lat, lng, areaLabel, label }) => goTo({ lat, lng, label: areaLabel ?? label })}
      intercept={(text) => {
        const parsed = /^[a-z]-/i.test(text) ? parseCode(text, appConfig.codePrefix) : null;
        if (!parsed) return null;
        return (
          <div>
            <Button variant="primary" loading={code.opening} onClick={() => void code.open(text)}>
              {t('openCode', { code: formatCode(parsed, appConfig.codePrefix) })}
            </Button>
            <p role="alert">{code.problem}</p>
          </div>
        );
      }}
      onEnter={(text) => void code.open(text)}
    />
  );

  const filters = (
    <div className={styles.filters} role="group" aria-label={t('filters')}>
      {TYPES.map((value) => {
        const Icon = STATUS_ICONS[TYPE_STATUS[value]];
        return (
          <ToggleChip
            key={value}
            status={TYPE_STATUS[value]}
            icon={<Icon weight="bold" aria-hidden="true" />}
            pressed={type === value}
            onChange={(pressed) => setType(pressed ? value : undefined)}
          >
            {t(`type.${value}`)}
          </ToggleChip>
        );
      })}
      {SPECIES.map((value) => (
        <ToggleChip
          key={value}
          icon={
            value === 'CAT' ? (
              <Cat weight="bold" aria-hidden="true" />
            ) : (
              <Dog weight="bold" aria-hidden="true" />
            )
          }
          pressed={species === value}
          onChange={(pressed) => setSpecies(pressed ? value : undefined)}
        >
          {t(`species.${value}`)}
        </ToggleChip>
      ))}
    </div>
  );

  const count = listed.hasMore
    ? t('countMore', { count: cards.length })
    : t('count', { count: cards.length });
  // A list that could not be read says nothing about what is in the area.
  const title = listed.error ? t('title') : !listed.cards ? t('searching') : count;

  const narrowing = (
    <div className={styles.more}>
      <ChipGroup
        label={t('since')}
        showLabel
        value={since}
        onChange={setSince}
        options={SINCE.map((value) => ({
          value,
          label: t(value === 'any' ? 'sinceAny' : value === 'week' ? 'sinceWeek' : 'sinceMonth'),
        }))}
      />
      {place && (
        <ChipGroup
          label={t('radius')}
          showLabel
          value={radius}
          onChange={changeRadius}
          options={RADII.map((value) => ({
            value,
            label: value === 'view' ? t('radiusView') : t('radiusKm', { km: value }),
          }))}
        />
      )}
    </div>
  );
  const active = [type, species, since !== 'any', radius !== 'view'].filter(Boolean).length;
  const clearFilters = () => {
    setType(undefined);
    setSpecies(undefined);
    setSince('any');
    setRadius('view');
  };

  const list = selection ? (
    <Suspense fallback={<LoadingList message={sighting('loading')} count={1} />}>
      <Detail selection={selection} onBack={() => select(null)} />
    </Suspense>
  ) : (
    <>
      {listed.error ? (
        <ErrorState
          title={t('errorTitle')}
          body={errorText(listed.error)}
          retryLabel={t('retry')}
          onRetry={listed.retry}
        />
      ) : !listed.cards ? (
        <LoadingList message={t('searching')} />
      ) : cards.length === 0 ? (
        <p className={styles.nothing}>
          {t.rich('emptyBody', { link: (words) => <Link href={routes.sighting}>{words}</Link> })}
        </p>
      ) : (
        <>
          <CardList
            cards={cards}
            inSight={IN_SIGHT}
            distances={place !== null}
            onSelectSighting={(id) => select({ kind: 'sighting', id })}
          />
          {listed.hasMore && (
            <div className={styles.next}>
              <Button
                variant="secondary"
                loading={listed.loadingMore}
                loadingLabel={t('loadingMore')}
                onClick={() => void listed.more()}
              >
                {t('more')}
              </Button>
            </div>
          )}
        </>
      )}
    </>
  );

  const locateButton = (
    <IconButton solid label={t('locate')} onClick={() => void locate()}>
      <Crosshair weight="bold" aria-hidden="true" />
    </IconButton>
  );

  const map = (
    <MapView
      className={styles.map}
      label={t('title')}
      items={items}
      center={start ?? SPAIN_VIEW.center}
      zoom={start ? START_ZOOM : SPAIN_VIEW.zoom}
      focus={place?.focus ?? (start ? undefined : { key: 'spain', bounds: SPAIN_BOUNDS })}
      area={km && place ? { center: place.area, radiusMeters: km * 1000 } : undefined}
      selectedId={
        selection ? (selection.kind === 'report' ? selection.code : selection.id) : undefined
      }
      spain
      bottomInset={wide ? 0 : cover}
      hold={!mapMayStart}
      onView={setView}
      onSelect={onMarker}
      onSelectMany={() => setSnap('full')}
    />
  );

  return (
    <div ref={screenRef} className={styles.explore}>
      {(!wide || selection) && <h1 className="visually-hidden">{t('title')}</h1>}
      {!online && <OfflineBanner />}
      <p className="visually-hidden" role="status">
        {listed.cards && !listed.loading && !listed.error ? count : ''}
      </p>
      {wide ? (
        <div className={styles.split}>
          <div className={styles.panel}>
            {!selection && (
              <div className={styles.panelHead}>
                <ExploreTitle />
                <div className={styles.bar}>
                  {search}
                  {locateButton}
                </div>
                <p role="alert" className={styles.problem}>
                  {locationProblem}
                </p>
                {filters}
                <details className={styles.narrow}>
                  <summary>
                    {t('narrow')}
                    <CaretDown weight="bold" aria-hidden="true" />
                  </summary>
                  {narrowing}
                </details>
                <h2>{title}</h2>
              </div>
            )}
            {list}
          </div>
          <div className={styles.ground}>
            {map}
            {!selection && <Legend className={styles.over} open />}
          </div>
        </div>
      ) : (
        <div className={styles.stage} data-snap={snap}>
          {map}
          <div className={styles.overlay}>
            <div className={styles.bar}>
              {search}
              {locateButton}
            </div>
            <p role="alert" className={styles.problem}>
              {locationProblem}
            </p>
            {/* What people filter by most is in sight; the rest is behind the first one. */}
            <div className={styles.chips}>
              <FiltersDialog
                active={active}
                // It follows a colon.
                result={title.charAt(0).toLowerCase() + title.slice(1)}
                onClear={clearFilters}
              >
                {narrowing}
                <Legend open />
              </FiltersDialog>
              {filters}
            </div>
          </div>
          <BottomSheet title={title} snap={snap} onSnapChange={setSnap} onCoverChange={setCover}>
            {list}
          </BottomSheet>
        </div>
      )}
    </div>
  );
}
