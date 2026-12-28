'use client';

// Animals offered for adoption: how each one stands, who has asked about it and,
// once adopted, how its profile reaches the new family.
import type { AnimalStatus, Interest, ShelterAnimal } from '@levy/shared';
import { Camera, Cat, Copy, Dog, Plus } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import {
  addShelterAnimalPhoto,
  createShelterAnimal,
  interests,
  transferCode,
  updateShelterAnimal,
  updateShelterAnimalPhoto,
} from '../../api/panel';
import { emailOf } from '../../drafts/payload';
import { reducePhoto } from '../../photos/reduce';
import { Button } from '../../ui/Button';
import { FacePointPicker } from '../../ui/FacePointPicker';
import { Photo } from '../../ui/Photo';
import { Segmented } from '../../ui/Segmented';
import { TextField } from '../../ui/TextField';
import { useAnimalText, useWhen } from '../animal/describe';
import { headFirst, photoSource } from '../animal/photo';
import { useAgeText } from '../shelters/age';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';
import { AnimalForm, animalInput, emptyAnimal, valuesOfShelterAnimal } from './AnimalForm';
import type { PartProps } from './Intakes';
import styles from './Panel.module.css';

const STEPS = ['ADOPTION_AVAILABLE', 'ADOPTION_RESERVED', 'ADOPTED'] as const;
type Step = (typeof STEPS)[number];

/** In this order: who still needs a home comes before who already has one. */
const LISTED: readonly AnimalStatus[] = [
  'ADOPTION_AVAILABLE',
  'ADOPTION_RESERVED',
  'AT_SHELTER',
  'ADOPTED',
  'RECLAIMED',
];

export function Adoptions({ shelterId, data, set, reload }: PartProps) {
  const t = useTranslations('panel');
  const [adding, setAdding] = useState(false);
  const animals = LISTED.flatMap((status) => data.animals.filter((each) => each.status === status));
  const replace = (next: ShelterAnimal) =>
    set({ ...data, animals: data.animals.map((each) => (each.id === next.id ? next : each)) });

  return (
    <div className={styles.section}>
      <header className={styles.head}>
        <h1>{t('tabs.adoptions')}</h1>
        <Button
          inline
          aria-expanded={adding}
          icon={<Plus weight="bold" aria-hidden="true" />}
          onClick={() => setAdding(!adding)}
        >
          {t('addAnimal')}
        </Button>
      </header>
      <p>{t('adoptionsLead')}</p>
      {adding && (
        <NewAnimal
          shelterId={shelterId}
          onDone={() => {
            setAdding(false);
            reload();
          }}
        />
      )}
      {animals.length === 0 && <p>{t('noAnimals')}</p>}
      <ul className={styles.grid}>
        {animals.map((animal) => (
          <li key={animal.id}>
            <Tile animal={animal} shelterId={shelterId} onChange={replace} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function NewAnimal({ shelterId, onDone }: { shelterId: string; onDone: () => void }) {
  const t = useTranslations('panel');
  const errorText = useErrorText();
  const [values, setValues] = useState(emptyAnimal);
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [key, setKey] = useState(() => crypto.randomUUID());

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setAsked(true);
    setProblem(undefined);
    const animal = animalInput(values);
    if (!animal.species) return;
    setBusy(true);
    try {
      await createShelterAnimal(shelterId, { animal: { ...animal, species: animal.species } }, key);
      onDone();
    } catch (error) {
      setProblem(errorText(error));
      setBusy(false);
    }
  };

  return (
    <form className={styles.form} onSubmit={(event) => void submit(event)} noValidate>
      <AnimalForm
        values={values}
        onChange={(next) => {
          setValues(next);
          setKey(crypto.randomUUID());
        }}
        missingSpecies={asked && !values.species}
      />
      <p role="alert" className={styles.error}>
        {problem}
      </p>
      <Button type="submit" loading={busy}>
        {t('saveAnimal')}
      </Button>
    </form>
  );
}

function Tile({
  animal,
  shelterId,
  onChange,
}: {
  animal: ShelterAnimal;
  shelterId: string;
  onChange: (animal: ShelterAnimal) => void;
}) {
  const t = useTranslations('panel');
  const text = useAnimalText();
  const age = useAgeText();
  const errorText = useErrorText();
  const name = animal.name ?? text.noun(animal);
  const [photo] = animal.photos;
  const Silhouette = animal.species === 'CAT' ? Cat : Dog;
  const [adopting, setAdopting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const step = STEPS.find((each) => each === animal.status);

  const run = async (change: () => Promise<ShelterAnimal>) => {
    setBusy(true);
    setProblem(undefined);
    try {
      onChange(await change());
      return true;
    } catch (error) {
      setProblem(errorText(error));
      return false;
    } finally {
      setBusy(false);
    }
  };

  // Only a reserved animal can be adopted: an available one is reserved on the way.
  const adopt = async () => {
    if (step === 'ADOPTION_AVAILABLE') {
      onChange(await updateShelterAnimal(shelterId, animal.id, { status: 'ADOPTION_RESERVED' }));
    }
    return updateShelterAnimal(shelterId, animal.id, { status: 'ADOPTED' });
  };

  const move = (next: Step) => {
    // Adopted cannot be undone: it is asked first.
    if (next === 'ADOPTED') setAdopting(true);
    else void run(() => updateShelterAnimal(shelterId, animal.id, { status: next }));
  };

  return (
    <article className={styles.tile} aria-label={name}>
      {photo ? (
        <Photo
          {...headFirst(photo)}
          alt={t('photoOf', { animal: name })}
          className={styles.large}
        />
      ) : (
        <span className={`${styles.large} ${styles.unpictured}`}>
          <Silhouette weight="fill" aria-hidden="true" />
        </span>
      )}
      <div>
        <h2>{name}</h2>
        <p className={styles.muted}>
          {[text.summary(animal), animal.approxAgeMonths !== null && age(animal.approxAgeMonths)]
            .filter(Boolean)
            .join(', ')}
        </p>
      </div>

      {animal.status === 'RECLAIMED' && <p className={styles.success}>{t('reclaimed')}</p>}
      {animal.status === 'AT_SHELTER' && <p>{t('notOffered')}</p>}
      {step && step !== 'ADOPTED' && !adopting && (
        <Segmented
          label={t('statusOf', { name })}
          options={STEPS.map((value) => ({ value, label: t(`status.${value}`) }))}
          value={step}
          onChange={move}
        />
      )}
      {adopting && step !== 'ADOPTED' && (
        <div className={styles.confirm}>
          <p>{t('adoptedExplain', { name })}</p>
          <Button loading={busy} onClick={() => void run(adopt)}>
            {t('adoptedConfirm', { name })}
          </Button>
          <Button variant="text" onClick={() => setAdopting(false)}>
            {t('cancel')}
          </Button>
        </div>
      )}
      {step === 'ADOPTED' && <HandCode shelterId={shelterId} animal={animal} name={name} />}
      {step && step !== 'ADOPTED' && <Interests shelterId={shelterId} animalId={animal.id} />}

      {animal.status !== 'RECLAIMED' && (
        <button
          type="button"
          className={styles.textButton}
          aria-expanded={editing}
          onClick={() => setEditing(!editing)}
        >
          {t('edit', { name })}
        </button>
      )}
      {editing && (
        <Editor
          animal={animal}
          busy={busy}
          run={run}
          shelterId={shelterId}
          onClose={() => setEditing(false)}
        />
      )}
      <p role="alert" className={styles.error}>
        {problem}
      </p>
    </article>
  );
}

function Editor({
  animal,
  shelterId,
  busy,
  run,
  onClose,
}: {
  animal: ShelterAnimal;
  shelterId: string;
  busy: boolean;
  run: (change: () => Promise<ShelterAnimal>) => Promise<boolean>;
  onClose: () => void;
}) {
  const t = useTranslations('panel');
  const [values, setValues] = useState(() => valuesOfShelterAnimal(animal));
  const [preparing, setPreparing] = useState(false);
  const [photo] = animal.photos;
  const [face, setFace] = useState(photo?.focal ?? null);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const { species, ...changes } = animalInput(values);
    void species;
    const saved = await run(async () => {
      const next = await updateShelterAnimal(shelterId, animal.id, changes);
      if (!photo || !face || face === photo.focal) return next;
      const moved = await updateShelterAnimalPhoto(shelterId, animal.id, photo.id, face);
      return { ...next, photos: next.photos.map((each) => (each.id === moved.id ? moved : each)) };
    });
    if (saved) onClose();
  };

  const addPhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    setPreparing(true);
    await run(async () => {
      const added = await addShelterAnimalPhoto(
        shelterId,
        animal.id,
        await reducePhoto(file),
        crypto.randomUUID(),
      );
      return { ...animal, photos: [...animal.photos, added] };
    });
    setPreparing(false);
  };

  return (
    <form className={styles.form} onSubmit={(event) => void save(event)} noValidate>
      {animal.photos.length < 3 && (
        <label className={styles.secondary}>
          <input
            type="file"
            accept="image/*"
            className="visually-hidden"
            disabled={preparing}
            onChange={(event) => void addPhoto(event)}
          />
          <Camera weight="bold" aria-hidden="true" />
          {preparing ? t('uploading') : t('addPhoto')}
        </label>
      )}
      {photo && (
        <div>
          <p className={styles.label}>{t('touchFace')}</p>
          <FacePointPicker
            src={photoSource(photo).src}
            name={animal.name ?? t('thisAnimal')}
            value={face}
            onChange={setFace}
          />
        </div>
      )}
      <AnimalForm values={values} onChange={setValues} fixedSpecies />
      <Button type="submit" loading={busy}>
        {t('saveChanges')}
      </Button>
    </form>
  );
}

/** Who asked about one animal, read when the tile opens. */
function Interests({ shelterId, animalId }: { shelterId: string; animalId: string }) {
  const t = useTranslations('panel');
  const when = useWhen();
  const load = useCallback(
    (signal: AbortSignal) => interests(shelterId, animalId, signal),
    [shelterId, animalId],
  );
  const { data } = useLoad<Interest[]>(load);
  const [open, setOpen] = useState(false);

  if (!data) return null;
  if (data.length === 0) return <p className={styles.muted}>{t('noInterests')}</p>;
  return (
    <>
      <button
        type="button"
        className={styles.textButton}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {t('interests', { count: data.length })}
      </button>
      {open && (
        <ul className={styles.history}>
          {data.map((interest) => (
            <li key={interest.id}>
              <span>
                <strong>{interest.name}</strong>{' '}
                <span className={styles.muted}>{when.short(interest.createdAt)}</span>
              </span>
              <a href={`mailto:${interest.email}`}>{interest.email}</a>
              {interest.phone && <a href={`tel:${interest.phone}`}>{interest.phone}</a>}
              {interest.message && <span>{interest.message}</span>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** The profile of an adopted animal goes to its family with a code that works once. */
function HandCode({
  shelterId,
  animal,
  name,
}: {
  shelterId: string;
  animal: ShelterAnimal;
  name: string;
}) {
  const t = useTranslations('panel');
  const errorText = useErrorText();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState<{ code: string; link: string }>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [copied, setCopied] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setProblem(undefined);
    if (email.trim() && !emailOf(email)) {
      setProblem(t('emailInvalid'));
      return;
    }
    setBusy(true);
    setCopied(false);
    try {
      setCode(await transferCode(shelterId, animal.id, emailOf(email)));
    } catch (error) {
      setProblem(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className={styles.form} onSubmit={(event) => void submit(event)} noValidate>
      <p>{t('handExplain', { name })}</p>
      {code && (
        <div role="status" className={styles.code}>
          <p>{t('codeIs')}</p>
          <p className={styles.big}>{code.code}</p>
          <button
            type="button"
            className={styles.textButton}
            onClick={() =>
              void navigator.clipboard.writeText(code.link).then(() => setCopied(true))
            }
          >
            <Copy weight="bold" aria-hidden="true" />
            {copied ? t('copied') : t('copyLink')}
          </button>
        </div>
      )}
      <TextField
        type="email"
        label={t('adopterEmail')}
        hint={t('adopterEmailHint')}
        value={email}
        autoComplete="off"
        onChange={(event) => setEmail(event.target.value)}
      />
      <p role="alert" className={styles.error}>
        {problem}
      </p>
      <Button type="submit" variant={code ? 'secondary' : 'primary'} loading={busy}>
        {t(code ? 'newCode' : 'makeCode')}
      </Button>
    </form>
  );
}
