'use client';

// One zone: the map moves under a circle of the size chosen. Everything else has a
// sensible answer already, so placing it and pressing the button is enough.
import { containsContact, distanceMeters } from '@huellas/shared';
import type { AlertZone, LatLng } from '@huellas/shared';
import { LockSimple, Trash } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { createAlertZone, deleteAlertZone, updateAlertZone } from '../../api/zones';
import { rememberedArea } from '../../geo/remembered';
import { TopBar } from '../../ui/Block';
import { Button } from '../../ui/Button';
import { boundsAround } from '../../ui/map/geometry';
import { MapView } from '../../ui/map/MapView';
import type { MapFocus } from '../../ui/map/MapView';
import { RadiusSlider } from '../../ui/RadiusSlider';
import { Switch } from '../../ui/Switch';
import { TextField } from '../../ui/TextField';
import { LocationButton } from '../places/LocationButton';
import { MARKING_ZOOM } from '../places/PlaceFields';
import { PlaceSearch } from '../places/PlaceSearch';
import { useErrorText } from '../shell/useErrorText';
import styles from './Zones.module.css';

const SPAIN = { lat: 40.1, lng: -3.6 };
const DEFAULT_RADIUS = 2000;
/** A movement that small is a pinch or a tremor, not another place. */
const SAME_PLACE_METERS = 40;

/** A name travels in notifications, which never carry a number or a contact. */
export function zoneNameOk(name: string): boolean {
  const trimmed = name.trim();
  return (
    trimmed.length > 0 && trimmed.length <= 40 && !/\d/.test(trimmed) && !containsContact(trimmed)
  );
}

interface Props {
  /** Missing for a new one. */
  zone?: AlertZone;
  others: AlertZone[];
  onBack: () => void;
  onSaved: (zone: AlertZone) => void;
  onDeleted: () => void;
}

export function ZoneEditor({ zone, others, onBack, onSaved, onDeleted }: Props) {
  const t = useTranslations('zones');
  const errorText = useErrorText();
  const [area] = useState(rememberedArea);
  const [location, setLocation] = useState<LatLng | undefined>(zone?.location ?? area ?? undefined);
  const [radius, setRadius] = useState(zone?.radiusMeters ?? DEFAULT_RADIUS);
  const [name, setName] = useState(() => {
    if (zone) return zone.name;
    const taken = new Set(others.map((other) => other.name));
    return [t('home'), t('work'), t('other')].find((each) => !taken.has(each)) ?? '';
  });
  const [reports, setReports] = useState(zone?.notifyReports ?? true);
  const [sightings, setSightings] = useState(zone?.notifySightings ?? true);
  const [active, setActive] = useState(zone?.status !== 'MUTED');
  const [focus, setFocus] = useState<MapFocus>();
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState<'save' | 'delete'>();
  const [asked, setAsked] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // Pressed again after a lost answer, it creates the zone once.
  const [key] = useState(() => crypto.randomUUID());

  const choose = (place: LatLng) => {
    setLocation(place);
    setFocus({ key: `${place.lat},${place.lng}`, bounds: boundsAround(place, radius) });
  };

  const picked = (center: LatLng, { byPerson, zoom }: { byPerson: boolean; zoom: number }) => {
    // Before there is a circle, only a movement close enough to mean a place counts.
    if (!byPerson || (!location && zoom < MARKING_ZOOM)) return;
    if (location && distanceMeters(location, center) < SAME_PLACE_METERS) return;
    setLocation(center);
  };

  const missingPlace = asked && !location;
  const missingName = asked && !zoneNameOk(name);
  const nothing = !reports && !sightings;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setAsked(true);
    setProblem(undefined);
    if (!location || !zoneNameOk(name) || nothing) return;
    setBusy('save');
    const fields = {
      name: name.trim(),
      location: { lat: location.lat, lng: location.lng },
      radiusMeters: radius,
      notifyReports: reports,
      notifySightings: sightings,
    };
    try {
      onSaved(
        zone
          ? await updateAlertZone(zone.id, { ...fields, status: active ? 'ACTIVE' : 'MUTED' })
          : await createAlertZone(fields, key),
      );
    } catch (error) {
      setProblem(errorText(error));
      setBusy(undefined);
    }
  };

  const remove = async () => {
    setBusy('delete');
    setProblem(undefined);
    try {
      await deleteAlertZone(zone!.id);
      onDeleted();
    } catch (error) {
      setProblem(errorText(error));
      setBusy(undefined);
    }
  };

  const title = zone ? t('editTitle', { name: zone.name }) : t('newTitle');

  return (
    <form className={styles.editor} onSubmit={(event) => void save(event)} noValidate>
      <div className={styles.editorHead}>
        <TopBar onBack={onBack} />
        <h1>{title}</h1>
        <p className={styles.private}>
          <LockSimple weight="bold" aria-hidden="true" />
          {t('private')}
        </p>
      </div>

      <div className={styles.editorMap}>
        <MapView
          label={t('mapLabel')}
          center={location ?? SPAIN}
          zoom={location ? 13 : 5}
          focus={focus}
          onPick={picked}
          area={location && { center: location, radiusMeters: radius }}
        />
      </div>

      <div className={styles.controls}>
        {location && <RadiusSlider value={radius} onChange={setRadius} />}
        <LocationButton
          label={t('here')}
          variant={location ? 'secondary' : 'primary'}
          onLocated={choose}
        />
        <PlaceSearch onPick={({ lat, lng }) => choose({ lat, lng })} />
        {!location && <p className={styles.hint}>{t('moveMap')}</p>}
        <p role="alert" className={styles.error}>
          {missingPlace && t('placeMissing')}
        </p>

        <TextField
          label={t('name')}
          value={name}
          maxLength={40}
          hint={t('nameHint')}
          error={missingName ? t('nameMissing') : undefined}
          onChange={(event) => setName(event.target.value)}
        />

        <fieldset className={styles.what}>
          <legend>{t('what')}</legend>
          <Switch
            label={t('reports')}
            detail={t('reportsDetail')}
            checked={reports}
            onChange={setReports}
          />
          <Switch
            label={t('sightings')}
            detail={t('sightingsDetail')}
            checked={sightings}
            onChange={setSightings}
          />
          <p role="alert" className={styles.error}>
            {nothing && t('nothing')}
          </p>
        </fieldset>
        {zone && (
          <Switch
            label={t('active')}
            detail={t('activeDetail')}
            checked={active}
            onChange={setActive}
          />
        )}

        <p role="alert" className={styles.error}>
          {problem}
        </p>
        <Button type="submit" loading={busy === 'save'} loadingLabel={t('saving')}>
          {t(zone ? 'save' : 'create')}
        </Button>

        {zone &&
          (deleting ? (
            <div className={styles.confirm}>
              <Button loading={busy === 'delete'} onClick={() => void remove()}>
                {t('deleteConfirm', { name: zone.name })}
              </Button>
              <Button variant="text" onClick={() => setDeleting(false)}>
                {t('deleteCancel')}
              </Button>
            </div>
          ) : (
            <Button
              variant="text"
              icon={<Trash weight="bold" aria-hidden="true" />}
              onClick={() => setDeleting(true)}
            >
              {t('delete')}
            </Button>
          ))}
      </div>
    </form>
  );
}
