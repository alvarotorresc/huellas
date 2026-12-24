'use client';

// Where and when: the three ways of saying the place, the map under its circle and a
// few words for the moment.
import { MapPin, MapTrifold } from '@phosphor-icons/react/dist/ssr';
import { distanceMeters } from '@huellas/shared';
import type { LatLng } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { momentOf } from '../../drafts/payload';
import type { SightingDraft, TimeChoice } from '../../drafts/sighting-draft';
import { rememberedArea } from '../../geo/remembered';
import { Button } from '../../ui/Button';
import { ChipGroup } from '../../ui/ChipGroup';
import { MapView } from '../../ui/map/MapView';
import type { MapFocus } from '../../ui/map/MapView';
import { TextField } from '../../ui/TextField';
import { WIDE_SCREEN, useMedia } from '../shell/useMedia';
import { Problem } from '../sighting/Problem';
import { LocationButton } from './LocationButton';
import styles from './PlaceFields.module.css';
import { PlaceSearch } from './PlaceSearch';

/** Closer than this, a place pointed at on the map means a street and not a town. */
export const MARKING_ZOOM = 12;
/** A movement that small is a pinch or a tremor, not another place. */
const SAME_PLACE_METERS = 40;
/** With its zone whole, also on the map of a phone. */
const PLACE_ZOOM = 13.4;
const SPAIN = { lat: 40.1, lng: -3.6 };

/** For `datetime-local`, which speaks the time of the device without a zone. */
export function toLocalInput(iso: string): string {
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export type Place = NonNullable<SightingDraft['location']>;

export interface PlaceValue {
  location?: Place;
  timeChoice?: TimeChoice;
  occurredAt?: string;
}

export type PlaceProblem = 'place' | 'time' | 'date' | 'future';

export function placeProblem(
  { location, timeChoice, occurredAt }: PlaceValue,
  now = Date.now(),
): PlaceProblem | null {
  if (!location) return 'place';
  if (!timeChoice) return 'time';
  if (timeChoice !== 'other') return null;
  if (!occurredAt) return 'date';
  return Date.parse(occurredAt) > now ? 'future' : null;
}

interface Props {
  value: PlaceValue;
  onChange: (changes: PlaceValue) => void;
  choices: readonly TimeChoice[];
  /** The question, where the title of the screen does not ask it. */
  whereLabel?: string;
  mapLabel: string;
  whenLabel: string;
  /** Shorter words for some moments, where the usual ones do not fit a row. */
  choiceLabels?: Partial<Record<TimeChoice, string>>;
  /** Said about the zone, under the place. */
  note: string;
  placeError?: string | false;
  timeError?: string | false;
  children?: ReactNode;
}

export function PlaceFields({
  value,
  onChange,
  choices,
  whereLabel,
  mapLabel,
  whenLabel,
  choiceLabels,
  note,
  placeError,
  timeError,
  children,
}: Props) {
  const t = useTranslations('sighting');
  const [area] = useState(rememberedArea);
  const [focus, setFocus] = useState<MapFocus>();
  const [searching, setSearching] = useState(!value.location);
  /** Asked for, to mark a place by hand before there is one. */
  const [byHand, setByHand] = useState(false);
  const mapRef = useRef<HTMLDivElement>(null);
  const changeRef = useRef<HTMLButtonElement>(null);
  const { location, timeChoice, occurredAt } = value;
  const wide = useMedia(WIDE_SCREEN);
  // On a phone a map of the whole country only pushes the rest down: none is drawn
  // until there is a place, or until it is asked for.
  const mapShown = wide || Boolean(location) || byHand;

  useEffect(() => {
    if (byHand) mapRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [byHand]);
  // What was pressed to choose the place is gone: on to what took its room.
  const [picks, setPicks] = useState(0);
  useEffect(() => {
    if (picks > 0) changeRef.current?.focus({ preventScroll: true });
  }, [picks]);
  // The latest moment the field offers: when the step was opened.
  const [latest] = useState(() => toLocalInput(new Date().toISOString()));

  const choose = (place: Place) => {
    setSearching(false);
    setPicks((before) => before + 1);
    onChange({ location: place });
    setFocus({ key: `${place.lat},${place.lng}`, center: place, zoom: PLACE_ZOOM });
  };

  const picked = (center: LatLng, { byPerson, zoom }: { byPerson: boolean; zoom: number }) => {
    if (!byPerson || zoom < MARKING_ZOOM) return;
    if (location && distanceMeters(location, center) < SAME_PLACE_METERS) return;
    setSearching(false);
    onChange({ location: { ...center, source: 'ADDRESS' } });
  };

  const changeTime = (choice: TimeChoice) =>
    onChange({
      timeChoice: choice,
      occurredAt: choice === 'other' ? undefined : momentOf(choice),
    });

  const here = (
    <LocationButton
      label={t('here')}
      variant={location || wide ? 'secondary' : 'primary'}
      onLocated={(point) => choose({ ...point, source: 'DEVICE' })}
    />
  );

  return (
    <div className={styles.fields}>
      <div className={styles.where} data-field>
        {whereLabel && (
          <div>
            <h3>{whereLabel}</h3>
            {searching && <p className={styles.hint}>{t('whereHint')}</p>}
          </div>
        )}
        <div className={styles.chosen}>
          <p role="status">
            {location && (
              <>
                <MapPin weight="fill" aria-hidden="true" />
                <span>
                  {location.label ?? t(location.source === 'DEVICE' ? 'placeHere' : 'placeMap')}
                </span>
              </>
            )}
          </p>
          {location && !searching && (
            <button ref={changeRef} type="button" onClick={() => setSearching(true)}>
              {t('change')}
            </button>
          )}
        </div>
        {searching && (
          <div className={styles.ways}>
            {!wide && here}
            <PlaceSearch
              className={styles.search}
              onPick={({ lat, lng, label, areaLabel }) =>
                choose({ lat, lng, label, areaLabel, source: 'ADDRESS' })
              }
            />
            {wide && here}
            {!mapShown && (
              <Button
                variant="text"
                icon={<MapTrifold weight="bold" aria-hidden="true" />}
                onClick={() => setByHand(true)}
              >
                {t('byHand')}
              </Button>
            )}
          </div>
        )}
        <Problem>{placeError}</Problem>
        {mapShown && (
          <div ref={mapRef} className={styles.picker}>
            <MapView
              label={mapLabel}
              center={location ?? area ?? SPAIN}
              zoom={location ? PLACE_ZOOM : area ? 13 : 5}
              focus={focus}
              onPick={picked}
            />
          </div>
        )}
        {/* One instruction about the map, the one that fits what there is. */}
        <p className={styles.hint}>
          {mapShown && t(location ? 'adjustMap' : 'moveMap')} {note}
        </p>
      </div>
      <div data-field>
        <ChipGroup
          label={whenLabel}
          showLabel
          value={timeChoice}
          onChange={changeTime}
          options={choices.map((choice) => ({
            value: choice,
            label: choiceLabels?.[choice] ?? t(`time.${choice}`),
          }))}
        />
        {timeChoice === 'other' && (
          <TextField
            className={styles.moment}
            type="datetime-local"
            label={t('dateTime')}
            value={occurredAt ? toLocalInput(occurredAt) : ''}
            max={latest}
            onChange={(event) => {
              const date = new Date(event.target.value);
              onChange({
                occurredAt: Number.isNaN(date.getTime()) ? undefined : date.toISOString(),
              });
            }}
          />
        )}
        <Problem>{timeError}</Problem>
      </div>
      {children}
    </div>
  );
}
