'use client';

import { Eye, HandHeart, MagnifyingGlass } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { BottomSheet } from '../../ui/BottomSheet';
import type { SheetSnap } from '../../ui/BottomSheet';
import { MapView } from '../../ui/map/MapView';
import { RadiusSlider } from '../../ui/RadiusSlider';
import { ReportCard } from '../../ui/ReportCard';
import { ToggleChip } from '../../ui/ToggleChip';
import { NEARBY, SPREAD, TIMELINE } from './data';
import { Section } from './Section';
import styles from './Showcase.module.css';

const TRIANA = { lat: 37.3805, lng: -6.0035 };
const FILTERS = [
  ['lost', MagnifyingGlass],
  ['seen', Eye],
  ['inCustody', HandHeart],
] as const;

function Explore() {
  const t = useTranslations('showcase');
  const [snap, setSnap] = useState<SheetSnap>('half');
  const [cover, setCover] = useState(0);
  const [selected, setSelected] = useState<string>();
  const [filters, setFilters] = useState<string[]>([]);
  const shown = useMemo(
    () => NEARBY.filter((item) => !filters.length || filters.includes(item.status)),
    [filters],
  );

  return (
    <div className={styles.phone}>
      <MapView
        label={t('map.explore')}
        items={shown}
        center={{ lat: 37.3748, lng: -6.0045 }}
        zoom={13.6}
        selectedId={selected}
        onSelect={setSelected}
        bottomInset={cover}
        spain
        className={styles.fill}
      />
      <div className={styles.filters}>
        {FILTERS.map(([status, Glyph]) => (
          <ToggleChip
            key={status}
            status={status}
            icon={<Glyph weight="bold" aria-hidden="true" />}
            pressed={filters.includes(status)}
            onChange={(on) =>
              setFilters(on ? [...filters, status] : filters.filter((f) => f !== status))
            }
          >
            {t(`filters.${status}`)}
          </ToggleChip>
        ))}
      </div>
      <BottomSheet
        title={t('nearbyTitle', { count: shown.length })}
        snap={snap}
        onSnapChange={setSnap}
        onCoverChange={setCover}
      >
        {shown.map((item) => (
          <ReportCard key={item.id} {...item} onSelect={() => setSelected(item.id)} />
        ))}
      </BottomSheet>
    </div>
  );
}

function Picker() {
  const t = useTranslations('showcase');
  const [center, setCenter] = useState(TRIANA);

  return (
    <>
      <MapView
        label={t('map.picker')}
        center={TRIANA}
        zoom={14}
        onPick={setCenter}
        className={styles.mapBox}
      />
      <p>{t('map.picked', { lat: center.lat.toFixed(3), lng: center.lng.toFixed(3) })}</p>
    </>
  );
}

function AlertArea() {
  const t = useTranslations('showcase');
  const [radiusMeters, setRadiusMeters] = useState(2000);
  const area = useMemo(() => ({ center: TRIANA, radiusMeters }), [radiusMeters]);

  return (
    <>
      <MapView
        label={t('map.area')}
        center={TRIANA}
        zoom={12.4}
        area={area}
        className={styles.mapBox}
      />
      <RadiusSlider value={radiusMeters} onChange={setRadiusMeters} />
    </>
  );
}

export function Maps() {
  const t = useTranslations('showcase');
  const [selected, setSelected] = useState<string>();
  const [stacked, setStacked] = useState(0);

  return (
    <>
      <Section id="map-sheet" title={t('sections.sheet')}>
        <Explore />
      </Section>
      <Section id="map-timeline" title={t('sections.timeline')}>
        <MapView
          label={t('map.timeline')}
          items={TIMELINE}
          center={{ lat: 37.381, lng: -6.003 }}
          zoom={13.6}
          className={styles.mapBox}
        />
      </Section>
      <Section id="map-spain" title={t('sections.spain')} wide>
        <MapView
          label={t('map.spain')}
          spain
          items={SPREAD}
          center={{ lat: 37.3805, lng: -6.0035 }}
          zoom={12}
          selectedId={selected}
          onSelect={setSelected}
          onSelectMany={(ids) => setStacked(ids.length)}
          className={styles.mapWide}
        />
        <p>
          {selected && t('map.selected', { name: selected })}
          {stacked > 0 && ` ${t('map.stacked', { count: stacked })}`}
        </p>
      </Section>
      <Section id="map-picker" title={t('sections.picker')}>
        <Picker />
      </Section>
      <Section id="map-area" title={t('sections.area')}>
        <AlertArea />
      </Section>
    </>
  );
}
