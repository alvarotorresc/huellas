'use client';

import { Cat, Dog, ArrowsOutSimple, HouseLine, Minus, Plus } from '@phosphor-icons/react/dist/ssr';
import type { LatLng } from '@levy/shared';
import type { GeoJSONSource, Map as MapLibreMap, Marker } from 'maplibre-gl';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Button, IconButton } from '../Button';
import { prefersReducedMotion } from '../motion';
import type { PhotoSource } from '../Photo';
import { Photo } from '../Photo';
import { Spinner } from '../Spinner';
import { STATUS_ICONS } from '../StatusTag';
import { useTheme } from '../theme';
import { groupOverlapping } from './cluster';
import {
  boundsAround,
  CANARY_BOUNDS,
  circleRing,
  isInCanaries,
  metersPerPixel,
  northOf,
  SPAIN_BOUNDS,
  ZONE_RADIUS_METERS,
} from './geometry';
import styles from './MapView.module.css';
import { mapStyle, SOURCE } from './style';

export interface MapItem {
  id: string;
  /** The published point, already moved away from the real one, except for a shelter. */
  point: LatLng;
  /** A shelter is the one thing with a public address: it gets a house and no zone. */
  status: 'lost' | 'seen' | 'inCustody' | 'shelter';
  name: string;
  /** Without one, the silhouette of its species is drawn. */
  photo?: PhotoSource;
  species?: 'DOG' | 'CAT';
  /** A few words under the photo: the hour, on the timeline of one animal. */
  tag?: string;
}

export type MapFocus = { key: string } & (
  { center: LatLng; zoom: number } | { bounds: [[number, number], [number, number]] }
);

export interface MapViewport {
  center: LatLng;
  zoom: number;
  west: number;
  south: number;
  east: number;
  north: number;
}

interface Props {
  /** Names the map for a screen reader. */
  label: string;
  items?: MapItem[];
  /** Where it opens. Later changes do not move it: `focus` does. */
  center: LatLng;
  zoom: number;
  /** Moves the map there when `key` changes: a place or an area somebody chose. */
  focus?: MapFocus;
  /** What is in sight each time the map comes to rest. */
  onView?: (view: MapViewport) => void;
  /** A picture of the place: it does not move, so that the page scrolls over it. */
  still?: boolean;
  selectedId?: string;
  onSelect?: (id: string) => void;
  /** Several animals that no zoom can pull apart. */
  onSelectMany?: (ids: string[]) => void;
  /**
   * Draws a fixed zone in the middle and reports what is under it: a published
   * zone, or one of the size of `area`, which the map then moves under.
   */
  onPick?: (center: LatLng, moved: { byPerson: boolean; zoom: number }) => void;
  /** An alert area: the whole of it is kept in sight. */
  area?: { center: LatLng; radiusMeters: number };
  /** Offers the whole of Spain, for maps of what is around. */
  spain?: boolean;
  /** Pixels covered at the bottom, by a sheet for instance. */
  bottomInset?: number;
  /** Not yet: something on the screen matters more than the map, which is heavy. */
  hold?: boolean;
  className?: string;
}

/** Below this zoom only numbers are drawn: a photo would look like a point. */
export const PHOTO_ZOOM = 11.5;
/*
 * A published place is only a zone, so there is nothing to see closer in. At this
 * zoom a whole zone still fits on a phone, photo on top included. Choosing a
 * place allows a step more.
 */
export const MAX_ZOOM = 14.5;
const PICKER_MAX_ZOOM = 15.5;
/** Room each marker needs, in pixels, photo or number. */
const PHOTO_BOX = { width: 66, height: 72 };
const TAGGED_BOX = { width: 72, height: 96 };
const BUBBLE_BOX = { width: 60, height: 60 };
/** How much the zoom has to change to regroup while the map is still moving. */
const REGROUP_ZOOM = 0.3;

interface Pin {
  key: string;
  ids: string[];
  element: HTMLDivElement;
}

type State = 'loading' | 'ready' | 'failed';

const duration = () => (prefersReducedMotion() ? 0 : 500);

/** Centres on what is left in sight above whatever covers the bottom. */
function pad(view: MapLibreMap, bottom: number, padded: { current: number }) {
  // With almost everything covered there is nothing to centre.
  if (bottom === padded.current || bottom > view.getContainer().clientHeight * 0.7) return;
  padded.current = bottom;
  view.easeTo({ padding: { top: 0, right: 0, bottom, left: 0 }, duration: 0 });
}

function goTo(view: MapLibreMap, target: MapFocus, ms: number) {
  if ('bounds' in target) {
    view.fitBounds(target.bounds, { padding: 24, duration: ms });
  } else {
    const { center, zoom } = target;
    view.easeTo({ center: [center.lng, center.lat], zoom, duration: ms });
  }
}

function cameraOf(view: MapLibreMap) {
  const { lng, lat } = view.getCenter();
  return { lng, lat, zoom: view.getZoom() };
}

function isAt(view: MapLibreMap, place: ReturnType<typeof cameraOf>): boolean {
  const now = cameraOf(view);
  return (
    Math.abs(now.zoom - place.zoom) < 0.01 &&
    Math.abs(now.lng - place.lng) < 1e-4 &&
    Math.abs(now.lat - place.lat) < 1e-4
  );
}

export function MapView({
  label,
  items = [],
  center,
  zoom,
  selectedId,
  onSelect,
  onSelectMany,
  onPick,
  focus,
  onView,
  still = false,
  area,
  spain = false,
  bottomInset = 0,
  hold = false,
  className,
}: Props) {
  const t = useTranslations('map');
  const theme = useTheme();
  const containerRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef(new Map<string, { marker: Marker; element: HTMLDivElement }>());
  const createMarkerRef = useRef<((element: HTMLDivElement) => Marker) | null>(null);
  const cameraRef = useRef({ center, zoom });
  const beforeRef = useRef<{ center: LatLng; zoom: number } | null>(null);
  const [state, setState] = useState<State>('loading');
  const [attempt, setAttempt] = useState(0);
  const [pins, setPins] = useState<Pin[]>([]);
  const [wide, setWide] = useState(false);
  const byId = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const pickRef = useRef(onPick);
  const viewRef = useRef(onView);
  const focusRef = useRef(focus);
  const stillRef = useRef(still);
  const focusedRef = useRef<string>(undefined);
  const paddedRef = useRef(0);
  /** Where the bounds asked for left the map, to know whether it is still there. */
  const framedRef = useRef<{ lng: number; lat: number; zoom: number } | null>(null);
  const insetRef = useRef(bottomInset);
  const areaRef = useRef(area);
  const picking = onPick !== undefined;

  useEffect(() => {
    pickRef.current = onPick;
    viewRef.current = onView;
    focusRef.current = focus;
    areaRef.current = area;
    insetRef.current = bottomInset;
  });

  /** Places the markers, and the zones of those drawn as a photo. */
  const arrange = useCallback(() => {
    const view = mapRef.current;
    const create = createMarkerRef.current;
    if (!view || !create) return;
    const z = view.getZoom();
    const photos = z >= PHOTO_ZOOM;
    const { clientWidth, clientHeight } = view.getContainer();
    const tagged = items.some((item) => item.tag);
    const box = !photos ? BUBBLE_BOX : tagged ? TAGGED_BOX : PHOTO_BOX;

    // The selected one names its group, then the lost ones.
    const rank = (item: MapItem) => (item.id === selectedId ? 0 : item.status === 'lost' ? 1 : 2);
    const points = [...items]
      .sort((a, b) => rank(a) - rank(b))
      .map((item) => {
        const at = view.project([item.point.lng, item.point.lat]);
        const lift =
          photos && item.status !== 'shelter'
            ? ZONE_RADIUS_METERS / metersPerPixel(item.point.lat, z)
            : 0;
        return { id: item.id, x: at.x, y: at.y - lift };
      })
      // What is off screen needs no marker. Before there is a size, keep all.
      .filter(
        (p) =>
          !clientWidth ||
          (p.x > -200 && p.x < clientWidth + 200 && p.y > -200 && p.y < clientHeight + 200),
      );

    const kept = new Set<string>();
    const next: Pin[] = [];
    const zones: LatLng[] = [];
    let selected: LatLng | undefined;
    const spacers: [number, number][] = [];

    for (const group of groupOverlapping(points, box.width, box.height)) {
      const first = byId.get(group.ids[0]!)!;
      const shelter = first.status === 'shelter';
      const shown = (photos || shelter) && (group.ids.length === 1 || first.id === selectedId);
      // A photo hangs from the top of its zone; a number sits amid its members.
      const top = shelter ? first.point : northOf(first.point, ZONE_RADIUS_METERS);
      const middle = shown ? undefined : view.unproject([group.x, group.y]);
      const lngLat: [number, number] = middle ? [middle.lng, middle.lat] : [top.lng, top.lat];
      const key = `${shown ? 'photo' : 'number'}:${group.ids.join(' ')}`;

      let entry = markersRef.current.get(key);
      if (!entry) {
        const element = document.createElement('div');
        entry = { element, marker: create(element) };
        entry.marker.setLngLat(lngLat).addTo(view);
        markersRef.current.set(key, entry);
      } else {
        entry.marker.setLngLat(lngLat);
      }
      kept.add(key);
      next.push({ key, ids: group.ids, element: entry.element });
      spacers.push(lngLat);
      if (shown && !shelter) {
        if (first.id === selectedId) selected = first.point;
        else zones.push(first.point);
      }
    }

    for (const [key, { marker }] of markersRef.current) {
      if (!kept.has(key)) {
        marker.remove();
        markersRef.current.delete(key);
      }
    }
    setPins((old) =>
      old.length === next.length && old.every((pin, i) => pin.key === next[i]!.key) ? old : next,
    );

    const ring = (point: LatLng, meters: number, properties = {}) => ({
      type: 'Feature' as const,
      properties: { selected: false, ...properties },
      geometry: { type: 'Polygon' as const, coordinates: [circleRing(point, meters)] },
    });
    void view.getSource<GeoJSONSource>('zones')?.setData({
      type: 'FeatureCollection',
      features: [
        ...zones.map((point) => ring(point, ZONE_RADIUS_METERS)),
        ...(selected ? [ring(selected, ZONE_RADIUS_METERS, { selected: true, alone: true })] : []),
        ...(area && !picking ? [ring(area.center, area.radiusMeters, { alone: true })] : []),
      ],
    });
    void view.getSource<GeoJSONSource>('spacers')?.setData({
      type: 'FeatureCollection',
      features: spacers.map((coordinates) => ({
        type: 'Feature',
        properties: {},
        geometry: { type: 'Point', coordinates },
      })),
    });
  }, [items, byId, selectedId, area, picking]);

  const arrangeRef = useRef(arrange);
  useEffect(() => {
    arrangeRef.current = arrange;
    if (state === 'ready') arrange();
  }, [arrange, state]);

  const sizePicker = useCallback(() => {
    const view = mapRef.current;
    const ring = ringRef.current;
    if (!view || !ring) return;
    const meters = areaRef.current?.radiusMeters ?? ZONE_RADIUS_METERS;
    const size = (2 * meters) / metersPerPixel(view.getCenter().lat, view.getZoom());
    ring.style.width = ring.style.height = `${size}px`;
  }, []);

  const pickerRef = useCallback(
    (node: HTMLDivElement | null) => {
      ringRef.current = node;
      sizePicker();
    },
    [sizePicker],
  );

  useEffect(() => {
    const element = containerRef.current;
    if (!element || hold) return;
    let cancelled = false;
    let view: MapLibreMap | undefined;
    const placed = markersRef.current;

    void (async () => {
      try {
        // Loaded only where there is a map: it is the heaviest part of the app.
        const maplibre = await import('./library');
        if (cancelled) return;
        maplibre.setWorkerUrl(
          new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).href,
        );
        view = new maplibre.Map({
          container: element,
          style: mapStyle(theme),
          center: [cameraRef.current.center.lng, cameraRef.current.center.lat],
          zoom: cameraRef.current.zoom,
          maxZoom: pickRef.current ? PICKER_MAX_ZOOM : MAX_ZOOM,
          minZoom: 3,
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
          interactive: !stillRef.current,
          // The credit is a condition of the map data: it is never collapsed.
          attributionControl: { compact: false },
          locale: { 'Map.Title': label },
        });
        view.touchZoomRotate.disableRotation();
        view.keyboard.disableRotation();
        const created = view;
        // Put where it belongs before any tile is asked for: tiles of a view that
        // nobody is going to see are the dearest thing to download.
        pad(created, insetRef.current, paddedRef);
        const target = focusRef.current;
        if (target && focusedRef.current !== target.key) {
          focusedRef.current = target.key;
          goTo(created, target, 0);
          if ('bounds' in target) framedRef.current = cameraOf(created);
        }
        // Another width would cut what was framed, unless somebody has moved it since.
        created.on('resize', () => {
          const asked = focusRef.current;
          const framed = framedRef.current;
          if (!framed || !asked || !('bounds' in asked)) return;
          if (focusedRef.current !== asked.key || !isAt(created, framed)) return;
          goTo(created, asked, 0);
          framedRef.current = cameraOf(created);
        });
        createMarkerRef.current = (markerElement) =>
          new maplibre.Marker({ element: markerElement, anchor: 'center' });
        mapRef.current = created;

        let broken = false;
        let grouped = created.getZoom();
        created.on('error', (event) => {
          // A tile that fails leaves a hole; a source that fails leaves nothing.
          if ('sourceId' in event && event.sourceId === SOURCE && !('tile' in event)) {
            broken = true;
            setState('failed');
          }
        });
        const report = () => {
          const bounds = created.getBounds();
          const { lat, lng } = created.getCenter();
          viewRef.current?.({
            center: { lat, lng },
            zoom: created.getZoom(),
            west: bounds.getWest(),
            south: bounds.getSouth(),
            east: bounds.getEast(),
            north: bounds.getNorth(),
          });
        };
        created.on('load', () => {
          // MapLibre still counts a failed source as loaded.
          if (broken) return;
          created.addImage('spacer', {
            width: 64,
            height: 64,
            data: new Uint8Array(64 * 64 * 4),
          });
          setState('ready');
          sizePicker();
          arrangeRef.current();
          report();
        });
        created.on('move', () => {
          sizePicker();
          if (Math.abs(created.getZoom() - grouped) < REGROUP_ZOOM) return;
          grouped = created.getZoom();
          arrangeRef.current();
        });
        created.on('moveend', (event) => {
          const { lat, lng } = created.getCenter();
          cameraRef.current = { center: { lat, lng }, zoom: created.getZoom() };
          grouped = created.getZoom();
          // Only the movements a finger, a wheel or a key caused carry their event.
          const byPerson = 'originalEvent' in event && event.originalEvent !== undefined;
          pickRef.current?.({ lat, lng }, { byPerson, zoom: created.getZoom() });
          arrangeRef.current();
          report();
        });
      } catch {
        // No WebGL, or the library did not arrive.
        if (!cancelled) setState('failed');
      }
    })();

    return () => {
      cancelled = true;
      for (const { marker } of placed.values()) marker.remove();
      placed.clear();
      view?.remove();
      mapRef.current = null;
      paddedRef.current = 0;
      framedRef.current = null;
      setPins([]);
      setState('loading');
    };
  }, [theme, attempt, label, sizePicker, hold]);

  // What covers the bottom is not part of the view.
  useEffect(() => {
    const view = mapRef.current;
    if (state === 'ready' && view) pad(view, bottomInset, paddedRef);
  }, [bottomInset, state]);

  const focusKey = focus?.key;
  useEffect(() => {
    const view = mapRef.current;
    const target = focusRef.current;
    if (state !== 'ready' || !view || !target || focusedRef.current === target.key) return;
    focusedRef.current = target.key;
    goTo(view, target, duration());
  }, [focusKey, state]);

  // A zone being placed stays under the finger: only a new size moves the camera.
  const fitKey =
    area &&
    (picking
      ? `${area.radiusMeters}`
      : `${area.center.lat},${area.center.lng},${area.radiusMeters}`);
  useEffect(() => {
    const view = mapRef.current;
    const zone = areaRef.current;
    if (state !== 'ready' || !view || !zone) return;
    const center = picking ? view.getCenter() : zone.center;
    view.fitBounds(boundsAround(center, zone.radiusMeters), { padding: 24, duration: duration() });
    sizePicker();
    arrangeRef.current();
  }, [fitKey, picking, sizePicker, state]);

  const toggleSpain = () => {
    const view = mapRef.current;
    if (!view) return;
    if (beforeRef.current) {
      const { center: back, zoom: level } = beforeRef.current;
      beforeRef.current = null;
      view.easeTo({ center: [back.lng, back.lat], zoom: level, duration: duration() });
    } else {
      beforeRef.current = cameraRef.current;
      view.fitBounds(SPAIN_BOUNDS, {
        padding: { top: 72, right: 24, bottom: 48, left: 24 },
        duration: duration(),
      });
    }
    setWide(beforeRef.current !== null);
  };

  const toCanaries = () => {
    mapRef.current?.fitBounds(CANARY_BOUNDS, { padding: 32, duration: duration() });
  };
  const inCanaries = items.filter((item) => isInCanaries(item.point)).length;

  const open = (ids: string[]) => {
    const view = mapRef.current;
    if (!view) return;
    if (ids.length === 1) {
      onSelect?.(ids[0]!);
      if (byId.get(ids[0]!)?.status === 'shelter') return;
      // A number says nothing about who it is: get close enough to see them.
      if (view.getZoom() < PHOTO_ZOOM) {
        const { lat, lng } = byId.get(ids[0]!)!.point;
        beforeRef.current = null;
        setWide(false);
        view.easeTo({ center: [lng, lat], zoom: PHOTO_ZOOM + 1.5, duration: duration() });
      }
      return;
    }
    const points = ids.map((id) => byId.get(id)!.point);
    const lngs = points.map((p) => p.lng);
    const lats = points.map((p) => p.lat);
    const bounds: [[number, number], [number, number]] = [
      [Math.min(...lngs), Math.min(...lats)],
      [Math.max(...lngs), Math.max(...lats)],
    ];
    const target = view.cameraForBounds(bounds, { padding: 80, maxZoom: MAX_ZOOM });
    // Already as close as it gets and still one: show them as a list.
    if (view.getZoom() >= MAX_ZOOM - 0.5) {
      onSelectMany?.(ids);
      return;
    }
    beforeRef.current = null;
    setWide(false);
    view.easeTo({
      center: target?.center ?? bounds[0],
      zoom: Math.max(Math.min(target?.zoom ?? MAX_ZOOM, MAX_ZOOM), view.getZoom() + 1),
      duration: duration(),
    });
  };

  return (
    <div
      className={[styles.map, className].filter(Boolean).join(' ')}
      style={{ '--map-inset': `${bottomInset}px` } as CSSProperties}
      data-state={state}
    >
      <div ref={containerRef} className={styles.canvas} />
      {onPick && state === 'ready' && (
        <div ref={pickerRef} className={styles.picker} aria-hidden="true" />
      )}
      {state === 'ready' && spain && (
        <div className={styles.views}>
          {wide && inCanaries > 0 && (
            <button type="button" className={styles.inset} onClick={toCanaries}>
              <span aria-hidden="true">{inCanaries}</span>
              <span>{t('canaries')}</span>
              <span className="visually-hidden">{t('canariesCount', { count: inCanaries })}</span>
            </button>
          )}
          <Button
            inline
            variant="secondary"
            className={styles.spain}
            icon={<ArrowsOutSimple weight="bold" aria-hidden="true" />}
            onClick={toggleSpain}
          >
            {t(wide ? 'back' : 'spain')}
          </Button>
        </div>
      )}
      {state === 'ready' && !still && (
        <div className={styles.zoom}>
          <IconButton solid label={t('zoomIn')} onClick={() => mapRef.current?.zoomIn()}>
            <Plus weight="bold" aria-hidden="true" />
          </IconButton>
          <IconButton solid label={t('zoomOut')} onClick={() => mapRef.current?.zoomOut()}>
            <Minus weight="bold" aria-hidden="true" />
          </IconButton>
        </div>
      )}
      {state === 'loading' && (
        <p className={styles.notice} role="status">
          <Spinner />
          {t('loading')}
        </p>
      )}
      {state === 'failed' && (
        <div className={`${styles.notice} ${styles.failed}`} role="alert">
          <p>{t('failed')}</p>
          <Button inline variant="secondary" onClick={() => setAttempt((n) => n + 1)}>
            {t('retry')}
          </Button>
        </div>
      )}
      {pins.map((pin) =>
        createPortal(
          <MarkerFace
            items={pin.ids.map((id) => byId.get(id)).filter((item) => item !== undefined)}
            photo={pin.key.startsWith('photo:')}
            selected={pin.ids[0] === selectedId}
            onOpen={() => open(pin.ids)}
          />,
          pin.element,
          pin.key,
        ),
      )}
    </div>
  );
}

interface FaceProps {
  items: MapItem[];
  photo: boolean;
  selected: boolean;
  onOpen: () => void;
}

/** A photo with its state, or a number for several. */
function MarkerFace({ items, photo, selected, onOpen }: FaceProps) {
  const t = useTranslations('map');
  const [first] = items;
  if (!first) return null;

  if (!photo) {
    const lost = items.some((item) => item.status === 'lost');
    return (
      <button
        type="button"
        className={styles.bubble}
        data-lost={lost || undefined}
        data-size={items.length > 9 ? 'large' : undefined}
        aria-label={t(first.status === 'shelter' ? 'shelters' : 'cluster', {
          count: items.length,
        })}
        onClick={onOpen}
      >
        {items.length}
      </button>
    );
  }

  if (first.status === 'shelter') {
    return (
      <button
        type="button"
        className={`${styles.marker} ${styles.house}`}
        aria-pressed={selected}
        aria-label={first.name}
        onClick={onOpen}
      >
        <HouseLine weight="fill" aria-hidden="true" />
      </button>
    );
  }

  const Icon = STATUS_ICONS[first.status];
  const Species = first.species === 'CAT' ? Cat : Dog;
  const others = items.length - 1;
  return (
    <button
      type="button"
      className={styles.marker}
      data-status={first.status}
      aria-pressed={selected}
      aria-label={[t('marker', { kind: first.status, name: first.name }), first.tag]
        .filter(Boolean)
        .join('. ')}
      onClick={onOpen}
    >
      {first.photo ? (
        <Photo {...first.photo} alt="" className={styles.face} priority />
      ) : (
        <span className={`${styles.face} ${styles.unpictured}`}>
          <Species weight="fill" aria-hidden="true" />
        </span>
      )}
      <span className={styles.kind} aria-hidden="true">
        {others > 0 ? `+${others}` : <Icon weight="bold" />}
      </span>
      {first.tag && <span className={styles.tag}>{first.tag}</span>}
    </button>
  );
}
