'use client';

// Correcting where and when an animal was seen: the same map and field as when it
// was published, opened only when asked.
import type { AuthorSighting, UpdateSighting } from '@huellas/shared';
import { MapPin } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '../../ui/Button';
import { placeProblem, PlaceFields } from '../places/PlaceFields';
import type { PlaceValue } from '../places/PlaceFields';
import styles from './Manage.module.css';

interface Props {
  sighting: AuthorSighting;
  busy: boolean;
  onSave: (changes: UpdateSighting) => Promise<void>;
}

const valueOf = (
  { exactLocation, locationSource, areaLabel, occurredAt }: AuthorSighting,
  unnamed: string,
) => ({
  location: exactLocation
    ? {
        ...exactLocation,
        source: locationSource ?? ('ADDRESS' as const),
        // Said as what it is: not where the phone is now.
        label: areaLabel ?? unnamed,
        ...(areaLabel && { areaLabel }),
      }
    : undefined,
  timeChoice: 'other' as const,
  occurredAt,
});

/** What differs from what is published. A new place comes with its own district. */
export function movedTo(
  sighting: AuthorSighting,
  { location, occurredAt }: PlaceValue,
): UpdateSighting {
  const before = sighting.exactLocation;
  const moved = location && (location.lat !== before?.lat || location.lng !== before?.lng);
  return {
    ...(moved && {
      location: { lat: location.lat, lng: location.lng, source: location.source },
      ...(location.areaLabel && { areaLabel: location.areaLabel }),
    }),
    ...(occurredAt && occurredAt !== sighting.occurredAt && { occurredAt }),
  };
}

export function Whereabouts({ sighting, busy, onSave }: Props) {
  const t = useTranslations('manage');
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState<PlaceValue>(() => valueOf(sighting, t('published')));
  const [tried, setTried] = useState(false);
  const problem = tried ? placeProblem(value) : null;

  if (!open) {
    return (
      <Button
        variant="secondary"
        inline
        icon={<MapPin weight="bold" aria-hidden="true" />}
        onClick={() => {
          setValue(valueOf(sighting, t('published')));
          setOpen(true);
        }}
      >
        {t('moveIt')}
      </Button>
    );
  }

  const save = async () => {
    setTried(true);
    if (placeProblem(value)) return;
    const changes = movedTo(sighting, value);
    if (Object.keys(changes).length > 0) await onSave(changes);
    setOpen(false);
  };

  return (
    <section className={styles.where} aria-label={t('moveIt')}>
      <PlaceFields
        value={value}
        onChange={(changes) => setValue((old) => ({ ...old, ...changes }))}
        choices={['other']}
        choiceLabels={{ other: t('dayAndTime') }}
        mapLabel={t('mapLabel')}
        whenLabel={t('when')}
        note={t('zoneNote')}
      />
      <div className={styles.whereActions}>
        <p role="alert" className={styles.problem}>
          {problem ? t(`where.${problem}`) : ''}
        </p>
        <Button inline loading={busy} loadingLabel={t('saving')} onClick={() => void save()}>
          {t('saveMove')}
        </Button>
        <Button variant="text" inline onClick={() => setOpen(false)}>
          {t('closeCancelMove')}
        </Button>
      </div>
    </section>
  );
}
