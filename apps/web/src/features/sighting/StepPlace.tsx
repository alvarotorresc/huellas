'use client';

import { MapPin } from '@phosphor-icons/react/dist/ssr';
import { distanceMeters } from '@huellas/shared';
import type { LatLng } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { momentOf } from '../../drafts/payload';
import { TIME_CHOICES } from '../../drafts/sighting-draft';
import type { SightingDraft, TimeChoice } from '../../drafts/sighting-draft';
import { rememberedArea } from '../../geo/remembered';
import { Block, Question, TopBar } from '../../ui/Block';
import { Button } from '../../ui/Button';
import { ChipGroup } from '../../ui/ChipGroup';
import { MapView } from '../../ui/map/MapView';
import type { MapFocus } from '../../ui/map/MapView';
import { StepDachshund } from '../../ui/pack/StepDachshund';
import { TextField } from '../../ui/TextField';
import { LocationButton } from '../places/LocationButton';
import { PlaceSearch } from '../places/PlaceSearch';
import styles from './Sighting.module.css';

/** Closer than this, a place pointed at on the map means a street and not a town. */
export const MARKING_ZOOM = 12;
/** A movement that small is a pinch or a tremor, not another place. */
const SAME_PLACE_METERS = 40;
const SPAIN = { lat: 40.1, lng: -3.6 };

/** For `datetime-local`, which speaks the time of the device without a zone. */
export function toLocalInput(iso: string): string {
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

interface Props {
  draft: SightingDraft;
  update: (changes: Partial<SightingDraft>) => void;
  onBack: () => void;
  onNext: () => void;
}

export function StepPlace({ draft, update, onBack, onNext }: Props) {
  const t = useTranslations('sighting');
  const [area] = useState(rememberedArea);
  const [focus, setFocus] = useState<MapFocus>();
  const [problem, setProblem] = useState<'place' | 'date' | 'future'>();
  const [searching, setSearching] = useState(!draft.location);
  const { location, timeChoice, occurredAt } = draft;
  // The latest moment the field offers: when the step was opened.
  const [latest] = useState(() => toLocalInput(new Date().toISOString()));

  const choose = (place: NonNullable<SightingDraft['location']>) => {
    setProblem(undefined);
    setSearching(false);
    update({ location: place });
    setFocus({ key: `${place.lat},${place.lng}`, center: place, zoom: 14 });
  };

  const picked = (center: LatLng, { byPerson, zoom }: { byPerson: boolean; zoom: number }) => {
    if (!byPerson || zoom < MARKING_ZOOM) return;
    if (location && distanceMeters(location, center) < SAME_PLACE_METERS) return;
    setProblem(undefined);
    setSearching(false);
    update({ location: { ...center, source: 'ADDRESS' } });
  };

  const changeTime = (choice: TimeChoice) => {
    setProblem(undefined);
    update({ timeChoice: choice, occurredAt: choice === 'other' ? undefined : momentOf(choice) });
  };

  const next = () => {
    if (!location) {
      setProblem('place');
      return;
    }
    if (timeChoice === 'other') {
      if (!occurredAt) {
        setProblem('date');
        return;
      }
      if (Date.parse(occurredAt) > Date.now()) {
        setProblem('future');
        return;
      }
    } else if (!occurredAt) {
      update({ occurredAt: momentOf(timeChoice) });
    }
    onNext();
  };

  return (
    <>
      <Block>
        <TopBar onBack={onBack} step={{ step: 2, total: 4 }} />
        <Question title={t('step2')} />
        <StepDachshund step={2} />
      </Block>
      <div className={styles.picker}>
        <MapView
          label={t('mapLabel')}
          center={location ?? area ?? SPAIN}
          zoom={location ? 14 : area ? 13 : 5}
          focus={focus}
          onPick={picked}
        />
      </div>
      <div className={styles.body}>
        <div className={styles.where}>
          <p className={styles.chosen} role="status">
            {location && (
              <>
                <MapPin weight="fill" aria-hidden="true" />
                {location.label ?? t(location.source === 'DEVICE' ? 'placeHere' : 'placeMap')}
              </>
            )}
          </p>
          {location && !searching && (
            <button type="button" className={styles.change} onClick={() => setSearching(true)}>
              {t('change')}
            </button>
          )}
        </div>
        {searching && (
          <>
            <LocationButton
              label={t('here')}
              variant={location ? 'secondary' : 'primary'}
              onLocated={(point) => choose({ ...point, source: 'DEVICE' })}
            />
            <PlaceSearch
              onPick={({ lat, lng, label, areaLabel }) =>
                choose({ lat, lng, label, areaLabel, source: 'ADDRESS' })
              }
            />
            {!location && <p className={styles.hint}>{t('moveMap')}</p>}
          </>
        )}
        <p className={styles.hint}>{t('zoneNote')}</p>
        <ChipGroup
          className={styles.row}
          label={t('when')}
          showLabel
          value={timeChoice}
          onChange={changeTime}
          options={TIME_CHOICES.map((value) => ({ value, label: t(`time.${value}`) }))}
        />
        {timeChoice === 'other' && (
          <TextField
            type="datetime-local"
            label={t('dateTime')}
            value={occurredAt ? toLocalInput(occurredAt) : ''}
            max={latest}
            onChange={(event) => {
              const date = new Date(event.target.value);
              update({
                occurredAt: Number.isNaN(date.getTime()) ? undefined : date.toISOString(),
              });
              setProblem(undefined);
            }}
          />
        )}
      </div>
      <div className={styles.bottom}>
        <p role="alert" className={styles.error}>
          {problem &&
            t(
              problem === 'place'
                ? 'placeMissing'
                : problem === 'date'
                  ? 'dateMissing'
                  : 'dateFuture',
            )}
        </p>
        <Button onClick={next}>{t('next')}</Button>
      </div>
    </>
  );
}
