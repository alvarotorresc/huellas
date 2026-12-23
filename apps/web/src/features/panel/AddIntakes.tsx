'use client';

// Several animals in one go: the photos are chosen together, and each one needs
// only to say whether it is a dog or a cat. Where and when are said once.
import { CATALOG_TEXTS, COLORS, catalog, SEXES, SIZES, SPECIES } from '@huellas/shared';
import type {
  Color,
  LatLng,
  Locale,
  Sex,
  Shelter,
  ShelterSightingData,
  Size,
  Species,
} from '@huellas/shared';
import { ArrowLeft, Camera, Check, Plus, Trash } from '@phosphor-icons/react/dist/ssr';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useId, useState } from 'react';
import type { ChangeEvent } from 'react';
import { ApiError } from '../../api/client';
import { publishIntake } from '../../api/panel';
import { chipOf } from '../../drafts/payload';
import { reducePhoto } from '../../photos/reduce';
import { Button, IconButton } from '../../ui/Button';
import { ChipGroup } from '../../ui/ChipGroup';
import { Photo } from '../../ui/Photo';
import { Spinner } from '../../ui/Spinner';
import { TextField } from '../../ui/TextField';
import { ToggleChip } from '../../ui/ToggleChip';
import { toLocalInput } from '../places/PlaceFields';
import { PlaceSearch } from '../places/PlaceSearch';
import { useErrorText } from '../shell/useErrorText';
import type { PartProps } from './Intakes';
import styles from './Panel.module.css';

export interface Draft {
  /** Sent again with the same content, it publishes the animal once. */
  key: string;
  photo?: { blob: Blob; url: string };
  species?: Species;
  colors: Color[];
  size?: Size;
  sex?: Sex;
  chip: string;
  comment: string;
  sensitive: boolean;
  state: 'draft' | 'sending' | 'sent' | 'failed';
  problem?: string;
}

export const newDraft = (photo?: Draft['photo']): Draft => ({
  key: crypto.randomUUID(),
  photo,
  colors: [],
  chip: '',
  comment: '',
  sensitive: false,
  state: 'draft',
});

interface Where extends LatLng {
  areaLabel?: string;
}

export function intakeData(draft: Draft, where: Where, occurredAt: string): ShelterSightingData {
  const chip = chipOf(draft.chip);
  return {
    species: draft.species!,
    location: { lat: where.lat, lng: where.lng, source: 'ADDRESS' },
    ...(where.areaLabel && { areaLabel: where.areaLabel }),
    occurredAt,
    colors: draft.colors,
    ...(draft.size && { size: draft.size }),
    ...(draft.sex && { sex: draft.sex }),
    ...(chip && { chipNumber: chip }),
    ...(draft.comment.trim() && { comment: draft.comment.trim() }),
    ...(draft.sensitive && { sensitive: true }),
  };
}

type When = 'today' | 'yesterday' | 'other';

const momentOf = (when: Exclude<When, 'other'>) =>
  new Date(Date.now() - (when === 'yesterday' ? 24 * 3_600_000 : 0)).toISOString();

export function AddIntakes({ shelterId, at, reload, shelter }: PartProps & { shelter: Shelter }) {
  const t = useTranslations('panel');
  const errorText = useErrorText();
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [preparing, setPreparing] = useState(0);
  const [unreadable, setUnreadable] = useState(0);
  const [elsewhere, setElsewhere] = useState<Where>();
  const [searching, setSearching] = useState(false);
  const [when, setWhen] = useState<When>('today');
  // Fixed once chosen, so that a retry sends the very same content.
  const [moment, setMoment] = useState(() => momentOf('today'));
  // The latest moment the field offers: when the screen opened.
  const [latest] = useState(() => toLocalInput(new Date().toISOString()));
  const [asked, setAsked] = useState(false);
  const [sending, setSending] = useState(false);

  const pending = drafts.filter((draft) => draft.state !== 'sent');
  const sent = drafts.length - pending.length;
  const unnamed = pending.filter((draft) => !draft.species);

  // Leaving with animals not yet published asks first.
  const risk = pending.length > 0;
  useEffect(() => {
    if (!risk) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [risk]);

  const patch = (key: string, changes: Partial<Draft>) =>
    setDrafts((old) => old.map((draft) => (draft.key === key ? { ...draft, ...changes } : draft)));

  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const files = [...(input.files ?? [])];
    input.value = '';
    setUnreadable(0);
    setPreparing(files.length);
    // One at a time: a phone has little memory to spare.
    for (const file of files) {
      try {
        const blob = await reducePhoto(file);
        const photo = { blob, url: URL.createObjectURL(blob) };
        setDrafts((old) => [...old, newDraft(photo)]);
      } catch {
        setUnreadable((n) => n + 1);
      }
      setPreparing((n) => n - 1);
    }
  };

  const remove = (draft: Draft) => {
    if (draft.photo) URL.revokeObjectURL(draft.photo.url);
    setDrafts((old) => old.filter((each) => each.key !== draft.key));
  };

  const publish = async () => {
    setAsked(true);
    if (pending.length === 0 || unnamed.length > 0) return;
    setSending(true);
    const where = elsewhere ?? shelter.location;
    for (const draft of pending) {
      patch(draft.key, { state: 'sending', problem: undefined });
      try {
        await publishIntake(
          shelterId,
          intakeData(draft, where, moment),
          draft.photo?.blob ?? null,
          draft.key,
        );
        patch(draft.key, { state: 'sent' });
      } catch (error) {
        patch(draft.key, { state: 'failed', problem: errorText(error) });
        // Without a connection the rest would fail the same way.
        if (error instanceof ApiError && error.offline) break;
      }
    }
    setSending(false);
    setAsked(false);
    reload();
  };

  const done = drafts.length > 0 && pending.length === 0;

  return (
    <div className={styles.section}>
      <header className={styles.head}>
        <Link href={at()} className={styles.link}>
          <ArrowLeft weight="bold" aria-hidden="true" />
          {t('backToIntakes')}
        </Link>
      </header>
      <h1>{t('add')}</h1>

      <div className={styles.shared}>
        <div>
          <p className={styles.label}>{t('where')}</p>
          <p className={styles.chosen}>
            {elsewhere ? (elsewhere.areaLabel ?? t('otherPlace')) : t('atShelter')}
          </p>
          {elsewhere ? (
            <button
              type="button"
              className={styles.textButton}
              onClick={() => setElsewhere(undefined)}
            >
              {t('atShelterAgain')}
            </button>
          ) : (
            <button
              type="button"
              className={styles.textButton}
              aria-expanded={searching}
              onClick={() => setSearching(!searching)}
            >
              {t('elsewhere')}
            </button>
          )}
          {searching && !elsewhere && (
            <PlaceSearch
              onPick={({ lat, lng, areaLabel }) => {
                setElsewhere({ lat, lng, areaLabel: areaLabel ?? undefined });
                setSearching(false);
              }}
            />
          )}
        </div>
        <div>
          <ChipGroup
            label={t('when')}
            showLabel
            value={when}
            onChange={(next) => {
              setWhen(next);
              if (next !== 'other') setMoment(momentOf(next));
            }}
            options={(['today', 'yesterday', 'other'] as const).map((value) => ({
              value,
              label: t(`days.${value}`),
            }))}
          />
          {when === 'other' && (
            <TextField
              type="datetime-local"
              label={t('dateTime')}
              value={toLocalInput(moment)}
              max={latest}
              onChange={(event) => {
                const date = new Date(event.target.value);
                if (!Number.isNaN(date.getTime())) setMoment(date.toISOString());
              }}
            />
          )}
        </div>
      </div>

      <div className={styles.pick}>
        <label className={styles.primary}>
          <input
            type="file"
            accept="image/*"
            multiple
            className="visually-hidden"
            onChange={(event) => void choose(event)}
          />
          <Camera weight="bold" aria-hidden="true" />
          {t('choosePhotos')}
        </label>
        <Button
          variant="secondary"
          icon={<Plus weight="bold" aria-hidden="true" />}
          onClick={() => setDrafts((old) => [...old, newDraft()])}
        >
          {t('withoutPhoto')}
        </Button>
      </div>
      <p role="status">
        {preparing > 0 && (
          <>
            <Spinner /> {t('preparing', { count: preparing })}
          </>
        )}
      </p>
      <p role="alert" className={styles.error}>
        {unreadable > 0 && t('unreadable', { count: unreadable })}
      </p>

      {unnamed.length > 1 && (
        <div className={styles.all}>
          <span>{t('allAre')}</span>
          {SPECIES.map((species) => (
            <Button
              key={species}
              variant="secondary"
              inline
              onClick={() =>
                setDrafts((old) =>
                  old.map((draft) => (draft.species ? draft : { ...draft, species })),
                )
              }
            >
              {t(`all.${species}`)}
            </Button>
          ))}
        </div>
      )}

      <ol className={styles.drafts}>
        {drafts.map((draft, index) => (
          <li key={draft.key}>
            <DraftRow
              number={index + 1}
              draft={draft}
              missing={asked && !draft.species}
              locked={sending || draft.state === 'sent'}
              // A change is another content, which needs another key.
              onChange={(changes) =>
                patch(draft.key, {
                  ...changes,
                  ...(draft.state === 'failed' && { key: crypto.randomUUID(), state: 'draft' }),
                })
              }
              onRemove={() => remove(draft)}
            />
          </li>
        ))}
      </ol>

      {drafts.length > 0 && (
        <div className={styles.bar}>
          <p role="status">
            {done
              ? t('allSent', { count: sent })
              : sending || sent > 0
                ? t('progress', { sent, total: drafts.length })
                : ''}
          </p>
          <p role="alert" className={styles.error}>
            {asked && unnamed.length > 0 && t('speciesMissing', { count: unnamed.length })}
          </p>
          {done ? (
            <Link href={at()} className={styles.primary}>
              <Check weight="bold" aria-hidden="true" />
              {t('seeIntakes')}
            </Link>
          ) : (
            <Button loading={sending} loadingLabel={t('publishing')} onClick={() => void publish()}>
              {t('publish', { count: pending.length })}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function DraftRow({
  number,
  draft,
  missing,
  locked,
  onChange,
  onRemove,
}: {
  number: number;
  draft: Draft;
  missing: boolean;
  locked: boolean;
  onChange: (changes: Partial<Draft>) => void;
  onRemove: () => void;
}) {
  const t = useTranslations('panel');
  const texts = CATALOG_TEXTS[useLocale() as Locale];
  const speciesId = useId();
  const animal = t('animalNumber', { number });
  const full = draft.colors.length >= catalog.colors.max;
  const [more, setMore] = useState(false);

  if (draft.state === 'sent') {
    return (
      <div className={`${styles.draft} ${styles.published}`}>
        {draft.photo && <Photo src={draft.photo.url} alt="" className={styles.thumb} />}
        <p>
          <Check weight="bold" aria-hidden="true" />
          {t('published', { animal })}
        </p>
      </div>
    );
  }

  return (
    <fieldset className={styles.draft} disabled={locked} data-missing={missing || undefined}>
      <legend className="visually-hidden">{animal}</legend>
      <div className={styles.draftHead}>
        {draft.photo ? (
          <Photo src={draft.photo.url} alt={t('photoOf', { animal })} className={styles.thumb} />
        ) : (
          <span className={`${styles.thumb} ${styles.unpictured}`}>{number}</span>
        )}
        <div className={styles.species}>
          {SPECIES.map((species) => (
            <label key={species}>
              <input
                type="radio"
                className="visually-hidden"
                name={speciesId}
                checked={draft.species === species}
                onChange={() => onChange({ species })}
              />
              <span>{t(`species.${species}`)}</span>
            </label>
          ))}
        </div>
        {draft.state === 'sending' ? (
          <Spinner />
        ) : (
          <IconButton label={t('removeAnimal', { number })} onClick={onRemove}>
            <Trash weight="bold" aria-hidden="true" />
          </IconButton>
        )}
      </div>
      <div className={styles.colors} role="group" aria-label={t('colorsOf', { number })}>
        {COLORS.map((color) => {
          const pressed = draft.colors.includes(color);
          return (
            <ToggleChip
              key={color}
              pressed={pressed}
              disabled={!pressed && full}
              onChange={(next) =>
                onChange({
                  colors: next
                    ? [...draft.colors, color]
                    : draft.colors.filter((each) => each !== color),
                })
              }
            >
              {texts.colors.values[color]}
            </ToggleChip>
          );
        })}
      </div>
      <div className={styles.fields}>
        <label>
          <span>{t('size')}</span>
          <select
            value={draft.size ?? ''}
            onChange={(event) => onChange({ size: (event.target.value || undefined) as Size })}
          >
            <option value="">{t('unknown')}</option>
            {SIZES.map((size) => (
              <option key={size} value={size}>
                {texts.sizes.values[size]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>{t('sex')}</span>
          <select
            value={draft.sex ?? ''}
            onChange={(event) => onChange({ sex: (event.target.value || undefined) as Sex })}
          >
            <option value="">{t('unknown')}</option>
            {SEXES.map((sex) => (
              <option key={sex} value={sex}>
                {texts.sexes.values[sex]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>{t('chipNumber')}</span>
          <input
            value={draft.chip}
            inputMode="numeric"
            autoComplete="off"
            aria-invalid={draft.chip.trim() !== '' && !chipOf(draft.chip) ? true : undefined}
            onChange={(event) => onChange({ chip: event.target.value })}
          />
        </label>
      </div>
      <button
        type="button"
        className={styles.textButton}
        aria-expanded={more}
        onClick={() => setMore(!more)}
      >
        {t('moreAbout')}
      </button>
      {more && (
        <div className={styles.fields}>
          <label className={styles.wide}>
            <span>{t('comment')}</span>
            <input
              value={draft.comment}
              maxLength={500}
              onChange={(event) => onChange({ comment: event.target.value })}
            />
          </label>
          {draft.photo && (
            <label className={`${styles.check} ${styles.wide}`}>
              <input
                type="checkbox"
                checked={draft.sensitive}
                onChange={(event) => onChange({ sensitive: event.target.checked })}
              />
              {t('sensitive')}
            </label>
          )}
        </div>
      )}
      <p role="alert" className={styles.error}>
        {draft.problem}
      </p>
    </fieldset>
  );
}
