'use client';

// Correcting an open report. Its profile is only updated if asked.
import type { OwnerLostReport, PhotoDto } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import {
  addReportPhoto,
  deleteReportPhoto,
  removeOwnerPhone,
  setOwnerPhone,
  updateAnimalFromReport,
  updateReport,
  updateReportPhoto,
} from '../../api/owner';
import { ApiError } from '../../api/client';
import { phoneOf } from '../../drafts/payload';
import { Question, TopBar } from '../../ui/Block';
import { Button } from '../../ui/Button';
import { TextField } from '../../ui/TextField';
import { Reauth } from '../account/Reauth';
import { AnimalFields } from '../animals/AnimalFields';
import { animalOf, badChip } from '../animals/fields';
import type { AnimalValues } from '../animals/fields';
import { PhotoManager } from '../animals/PhotoManager';
import { PlaceFields, placeProblem } from '../places/PlaceFields';
import type { PlaceValue } from '../places/PlaceFields';
import { useErrorText } from '../shell/useErrorText';
import styles from './Mine.module.css';

interface Props {
  report: OwnerLostReport;
  onSaved: (report: OwnerLostReport) => void;
  onBack: () => void;
}

function valuesOfReport(report: OwnerLostReport): AnimalValues {
  return {
    species: report.species,
    name: report.name ?? '',
    breedKey: report.breedKey ?? undefined,
    size: report.size ?? undefined,
    sex: report.sex ?? undefined,
    colors: report.colors,
    coatLength: report.coatLength ?? undefined,
    collar: report.collar ?? undefined,
    collarColor: report.collarColor ?? undefined,
    marks: report.marks,
    noMarksSeen: false,
    marksNote: report.marksNote ?? '',
    chipNumber: report.chipNumber ?? '',
  };
}

export function EditReport({ report, onSaved, onBack }: Props) {
  const t = useTranslations('mine');
  const errorText = useErrorText();
  const name = report.name ?? t('yourAnimal');
  const [values, setValues] = useState(() => valuesOfReport(report));
  const [place, setPlace] = useState<PlaceValue>(() => ({
    location: report.exactLocation
      ? {
          ...report.exactLocation,
          source: report.locationSource ?? 'ADDRESS',
          label: report.areaLabel ?? t('currentPlace'),
          areaLabel: report.areaLabel,
        }
      : undefined,
    timeChoice: 'other',
    occurredAt: report.lostAt ?? undefined,
  }));
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [done, setDone] = useState<'saved' | 'offer' | 'profile'>();

  const save = async () => {
    const fields = animalOf(values);
    const found = placeProblem(place);
    if (values.colors.length === 0 || !values.size) return setProblem(t('essentials'));
    if (found) return setProblem(t(found === 'future' ? 'timeFuture' : 'placeOrTime'));
    if (!fields || badChip(values)) return;
    setSaving(true);
    setProblem(undefined);
    try {
      const { location, occurredAt } = place;
      const { offerAnimalUpdate, ...next } = await updateReport(report.id, {
        ...fields,
        location: { lat: location!.lat, lng: location!.lng, source: location!.source },
        areaLabel: location!.areaLabel ?? null,
        lostAt: occurredAt,
      });
      onSaved(next);
      setDone(offerAnimalUpdate ? 'offer' : 'saved');
    } catch (error) {
      setProblem(errorText(error));
    } finally {
      setSaving(false);
    }
  };

  const copyToProfile = async () => {
    try {
      await updateAnimalFromReport(report.id);
      setDone('profile');
    } catch (error) {
      setProblem(errorText(error));
    }
  };

  return (
    <>
      <TopBar onBack={onBack} />
      <Question title={t('editTitle', { name })} />
      <div className={styles.halves}>
        <div className={styles.body}>
          <PhotoManager
            photos={report.photos}
            name={name}
            onChange={(photos: PhotoDto[]) => onSaved({ ...report, photos })}
            actions={{
              add: (photo, focal, key) => addReportPhoto(report.id, photo, focal, key),
              focus: (photoId, focal) => updateReportPhoto(report.id, photoId, focal),
              remove: (photoId) => deleteReportPhoto(report.id, photoId),
            }}
          />
          <AnimalFields
            value={values}
            fixedSpecies
            onChange={(changes) => {
              setDone(undefined);
              setValues((old) => ({ ...old, ...changes }));
            }}
          />
        </div>
        <div>
          <PlaceFields
            value={place}
            onChange={(changes) => {
              setDone(undefined);
              setPlace((old) => ({ ...old, ...changes }));
            }}
            choices={['now', 'hour', 'other']}
            mapLabel={t('placeMapLabel')}
            whenLabel={t('lostWhen')}
            choiceLabels={{ other: t('otherTime') }}
            note={t('zoneNote')}
          />
          <div className={styles.body}>
            <OwnerPhoneSetting report={report} onSaved={onSaved} />
          </div>
        </div>
      </div>
      <div className={styles.bottom}>
        <p role="alert" className={styles.error}>
          {problem}
        </p>
        {done === 'offer' && (
          <>
            <p role="status">{t('offerProfile', { name })}</p>
            <Button variant="secondary" onClick={() => void copyToProfile()}>
              {t('updateProfile')}
            </Button>
          </>
        )}
        <p role="status">
          {done === 'saved' || done === 'offer'
            ? t('saved')
            : done === 'profile'
              ? t('profileSaved')
              : ''}
        </p>
        <Button loading={saving} loadingLabel={t('saving')} onClick={() => void save()}>
          {t('save')}
        </Button>
      </div>
    </>
  );
}

/** The number others can ask for. Changing it on a published report asks who you are. */
function OwnerPhoneSetting({ report, onSaved }: Pick<Props, 'report' | 'onSaved'>) {
  const t = useTranslations('mine');
  const errorText = useErrorText();
  const [phone, setPhone] = useState('');
  const [reauth, setReauth] = useState<'set' | 'remove'>();
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState<string>();

  const run = async (action: 'set' | 'remove') => {
    setProblem(undefined);
    setMessage('');
    const number = phoneOf(phone);
    if (action === 'set' && !number) return setProblem(t('phoneInvalid'));
    try {
      if (action === 'set') await setOwnerPhone(report.id, number!);
      else await removeOwnerPhone(report.id);
      setReauth(undefined);
      setMessage(t(action === 'set' ? 'phoneSaved' : 'phoneRemoved'));
      onSaved({ ...report, hasPhone: action === 'set' });
    } catch (error) {
      if (error instanceof ApiError && error.code === 'REAUTH_REQUIRED') setReauth(action);
      else setProblem(errorText(error));
    }
  };

  return (
    <section className={styles.phone} aria-labelledby="phone-title">
      <h2 id="phone-title">{t('phoneTitle')}</h2>
      <p>{t(report.hasPhone ? 'phoneOn' : 'phoneOff')}</p>
      <TextField
        type="tel"
        label={t(report.hasPhone ? 'phoneNew' : 'phone')}
        value={phone}
        autoComplete="tel"
        error={problem}
        onChange={(event) => setPhone(event.target.value)}
      />
      <Button variant="secondary" onClick={() => void run('set')}>
        {t('phoneSave')}
      </Button>
      {report.hasPhone && (
        <Button variant="text" onClick={() => void run('remove')}>
          {t('phoneRemove')}
        </Button>
      )}
      {reauth && <Reauth onDone={() => void run(reauth)} />}
      <p role="status">{message}</p>
    </section>
  );
}
