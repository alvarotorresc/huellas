'use client';

// Where the animal was seen, next to where it was lost.
import type { OwnerLostReport, OwnerMatch } from '@levy/shared';
import { useTranslations } from 'next-intl';
import { useId } from 'react';
import { boundsOfZones } from '../../ui/map/geometry';
import type { MapItem } from '../../ui/map/MapView';
import { useWhen } from '../animal/describe';
import { photoSource } from '../animal/photo';
import { PlaceMap } from '../places/PlaceMap';
import { WIDE_SCREEN, useMedia } from '../shell/useMedia';
import styles from './Match.module.css';

export function MatchPlaces({ report, match }: { report: OwnerLostReport; match: OwnerMatch }) {
  const t = useTranslations('match');
  const when = useWhen();
  const titleId = useId();
  // On a phone the page scrolls over the map, on the way to the answers.
  const wide = useMedia(WIDE_SCREEN);
  const { sighting } = match;
  if (!sighting.location) return null;

  const name = report.name ?? t('yourAnimal');
  const [mine] = report.photos;
  const items: MapItem[] = [
    {
      id: match.id,
      point: sighting.location,
      status: sighting.inCustody ? 'inCustody' : 'seen',
      name: sighting.areaLabel ?? t('mapPoint'),
      species: sighting.species,
      photo: sighting.photo ? photoSource(sighting.photo, 'thumb') : undefined,
      tag: when.short(sighting.occurredAt, sighting.location),
    },
  ];
  if (report.location) {
    items.push({
      id: 'report',
      point: report.location,
      status: 'lost',
      name,
      species: report.species,
      photo: mine && photoSource(mine, 'thumb'),
      tag: report.lostAt ? when.short(report.lostAt, report.location) : undefined,
    });
  }

  return (
    <section className={styles.where} aria-labelledby={titleId}>
      <h3 id={titleId}>{t('where')}</h3>
      <PlaceMap
        key={wide ? 'wide' : 'narrow'}
        label={t('mapLabel', { name })}
        items={items}
        selectedId={match.id}
        center={sighting.location}
        zoom={13}
        focus={{ key: match.id, bounds: boundsOfZones(items.map(({ point }) => point)) }}
        still={!wide}
      />
      <p>{t('mapNote')}</p>
    </section>
  );
}
