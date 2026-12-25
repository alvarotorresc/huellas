'use client';

// One profile: its data, its photos, its history and the way out.
import type { AnimalDto } from '@levy/shared';
import { Megaphone } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  addAnimalPhoto,
  cameBack,
  createAnimal,
  deleteAnimal,
  deleteAnimalPhoto,
  updateAnimal,
  updateAnimalPhoto,
} from '../../api/owner';
import { fromDataUrl } from '../../photos/reduce';
import { Button, ButtonLink } from '../../ui/Button';
import { FacePointPicker } from '../../ui/FacePointPicker';
import { useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';
import { PhotoInput } from '../sighting/PhotoInput';
import { AnimalFields } from './AnimalFields';
import { animalOf, badChip, EMPTY_ANIMAL, valuesOf } from './fields';
import type { AnimalValues } from './fields';
import { PhotoManager } from './PhotoManager';
import { FACE_GUESS } from '../../ui/focal';
import styles from './Animals.module.css';

interface Props {
  /** Missing for a new one. */
  animal?: AnimalDto;
  onSaved: (animal: AnimalDto) => void;
  onDeleted: () => void;
  /** It has just been created, on the previous screen. */
  justCreated?: boolean;
}

export function AnimalEditor({ animal, onSaved, onDeleted, justCreated = false }: Props) {
  const t = useTranslations('animals');
  const routes = useRoutes();
  const errorText = useErrorText();
  const [values, setValues] = useState<AnimalValues>(() =>
    animal ? valuesOf(animal) : EMPTY_ANIMAL,
  );
  const [picture, setPicture] = useState<{ dataUrl: string; focal: { x: number; y: number } }>();
  const [saving, setSaving] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [saved, setSaved] = useState(justCreated);
  const [problem, setProblem] = useState<string>();
  const [deleting, setDeleting] = useState(false);
  const keysRef = useRef({ animal: '', photo: '' });
  const name = values.name.trim() || t('thisAnimal');
  const open = animal?.reports.find((report) => report.status === 'OPEN');

  const change = (changes: Partial<AnimalValues>) => {
    setSaved(false);
    setProblem(undefined);
    setValues((old) => ({ ...old, ...changes }));
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const fields = animalOf(values);
    if (!fields) {
      setProblem(t('speciesMissing'));
      return;
    }
    if (badChip(values)) return;
    setSaving(true);
    setProblem(undefined);
    try {
      if (animal) {
        onSaved(await updateAnimal(animal.id, fields));
      } else {
        keysRef.current.animal ||= window.crypto.randomUUID();
        const created = await createAnimal(fields, keysRef.current.animal);
        if (picture) {
          keysRef.current.photo ||= window.crypto.randomUUID();
          const photo = await addAnimalPhoto(
            created.id,
            fromDataUrl(picture.dataUrl),
            picture.focal,
            keysRef.current.photo,
          );
          created.photos = [photo];
        }
        onSaved(created);
      }
      setSaved(true);
    } catch (error) {
      setProblem(errorText(error));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    setProblem(undefined);
    try {
      await deleteAnimal(animal!.id);
      onDeleted();
    } catch (error) {
      setProblem(errorText(error));
    }
  };

  return (
    <div className={styles.editor}>
      <div className={styles.first}>
        {animal && !open && (
          <ButtonLink
            icon={<Megaphone weight="bold" aria-hidden="true" />}
            href={`${routes.lost}?animal=${animal.id}`}
          >
            {t('lost')}
          </ButtonLink>
        )}
        {open && (
          <ButtonLink href={`${routes.mine}?report=${open.id}`}>{t('openReport')}</ButtonLink>
        )}
        {animal?.status === 'UNRESOLVED' && <CameBack animal={animal} onSaved={onSaved} />}

        {animal ? (
          <PhotoManager
            photos={animal.photos}
            name={name}
            onChange={(photos) => onSaved({ ...animal, photos })}
            actions={{
              add: (photo, focal, key) => addAnimalPhoto(animal.id, photo, focal, key),
              focus: (photoId, focal) => updateAnimalPhoto(animal.id, photoId, focal),
              remove: (photoId) => deleteAnimalPhoto(animal.id, photoId),
            }}
          />
        ) : picture ? (
          <FacePointPicker
            src={picture.dataUrl}
            name={name}
            value={picture.focal}
            onChange={(focal) => setPicture({ ...picture, focal })}
          />
        ) : (
          <PhotoInput
            title={t('addPhoto')}
            detail={t('photoDetail')}
            onPreparing={setPreparing}
            onPhoto={(dataUrl) => setPicture({ dataUrl, focal: FACE_GUESS })}
          />
        )}
      </div>

      <form className={styles.fields} onSubmit={(event) => void save(event)} noValidate>
        <AnimalFields value={values} onChange={change} fixedSpecies={animal !== undefined} />
        <p role="alert" className={styles.error}>
          {problem}
        </p>
        <Button
          type="submit"
          loading={saving || preparing}
          loadingLabel={saving ? t('saving') : t('save')}
        >
          {t('save')}
        </Button>
        <p role="status" className={styles.hint}>
          {saved ? t('saved') : ''}
        </p>
      </form>

      {animal && (
        <div className={styles.last}>
          {animal.reports.length > 0 && <History animal={animal} />}

          <section className={styles.fields}>
            <p className={styles.hint}>{t('code', { code: animal.code })}</p>
            {!deleting ? (
              <Button variant="text" onClick={() => setDeleting(true)}>
                {t('delete')}
              </Button>
            ) : open ? (
              <>
                <p role="alert">{t('deleteBlocked')}</p>
                <ButtonLink href={`${routes.mine}?report=${open.id}`}>{t('openReport')}</ButtonLink>
              </>
            ) : (
              <>
                <p role="alert">
                  {t(animal.reports.length ? 'deleteExplainHistory' : 'deleteExplain', { name })}
                </p>
                <Button variant="secondary" onClick={() => void remove()}>
                  {t('deleteConfirm')}
                </Button>
                <Button variant="text" onClick={() => setDeleting(false)}>
                  {t('deleteCancel')}
                </Button>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

/** The search ended without finding it, and it turned up. */
function CameBack({ animal, onSaved }: { animal: AnimalDto; onSaved: (next: AnimalDto) => void }) {
  const t = useTranslations('animals');
  const errorText = useErrorText();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const name = animal.name ?? t('thisAnimal');

  const confirm = async () => {
    setBusy(true);
    setProblem(undefined);
    try {
      onSaved(await cameBack(animal.id));
    } catch (error) {
      setProblem(errorText(error));
      setBusy(false);
    }
  };

  return (
    <section className={styles.fields} aria-labelledby="back-title">
      <h2 id="back-title">{t('unresolved', { name })}</h2>
      {asking ? (
        <>
          <p>{t('backExplain', { name })}</p>
          <Button loading={busy} onClick={() => void confirm()}>
            {t('backConfirm')}
          </Button>
          <Button variant="text" onClick={() => setAsking(false)}>
            {t('backCancel')}
          </Button>
        </>
      ) : (
        <Button variant="secondary" onClick={() => setAsking(true)}>
          {t('back', { name })}
        </Button>
      )}
      <p role="alert" className={styles.error}>
        {problem}
      </p>
    </section>
  );
}

const HISTORY = {
  DRAFT: 'reportDraft',
  OPEN: 'reportOpen',
  CLOSED: 'reportClosed',
  ARCHIVED: 'reportArchived',
  WITHDRAWN: 'reportWithdrawn',
} as const;

/** Every report there has been of this animal. */
function History({ animal }: { animal: AnimalDto }) {
  const t = useTranslations('animals');
  const routes = useRoutes();

  return (
    <section className={styles.fields} aria-labelledby="history-title">
      <h2 id="history-title">{t('history')}</h2>
      <ul className={styles.history}>
        {animal.reports.map((report) => {
          const date = report.lostAt
            ? new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long' }).format(
                new Date(report.lostAt),
              )
            : '';
          const text = t(HISTORY[report.status], { date });
          return (
            <li key={report.id}>
              {report.status === 'OPEN' ? (
                <Link href={`${routes.mine}?report=${report.id}`}>{text}</Link>
              ) : report.status === 'DRAFT' ? (
                <Link href={`${routes.lost}?animal=${animal.id}`}>{text}</Link>
              ) : (
                text
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
