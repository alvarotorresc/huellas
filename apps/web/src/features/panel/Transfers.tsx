'use client';

// Animals somebody says they have brought: the shelter says whether they arrived.
import type { ExploreCard, Shelter, ShelterTransfer } from '@huellas/shared';
import { Check, HandHeart, X } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';
import type { FormEvent } from 'react';
import { isContentChanged } from '../../api/client';
import { acceptTransfer, handOver, rejectTransfer } from '../../api/panel';
import { explore } from '../../api/public';
import { Button } from '../../ui/Button';
import { Photo } from '../../ui/Photo';
import { TextField } from '../../ui/TextField';
import { useAnimalText, useWhen } from '../animal/describe';
import { photoSource } from '../animal/photo';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';
import type { PartProps } from './Intakes';
import styles from './Panel.module.css';

export function Transfers({ shelter, ...props }: PartProps & { shelter: Shelter }) {
  const t = useTranslations('panel');
  const [recording, setRecording] = useState(false);
  const waiting = props.data.transfers.filter((each) => each.status === 'REQUESTED');
  const answered = props.data.transfers.filter((each) => each.status !== 'REQUESTED');

  return (
    <div className={styles.section}>
      <header className={styles.head}>
        <h1>{t('tabs.transfers')}</h1>
      </header>
      {waiting.length === 0 && <p>{t('noTransfers')}</p>}
      <ul className={styles.cards}>
        {waiting.map((transfer) => (
          <li key={transfer.id} className={styles.card}>
            <Pending transfer={transfer} {...props} />
          </li>
        ))}
      </ul>

      <button
        type="button"
        className={styles.textButton}
        aria-expanded={recording}
        onClick={() => setRecording(!recording)}
      >
        {t('handover')}
      </button>
      {recording && <Handover shelter={shelter} {...props} />}

      {answered.length > 0 && (
        <>
          <h2>{t('history')}</h2>
          <ul className={styles.history}>
            {answered.map((transfer) => (
              <History key={transfer.id} transfer={transfer} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function Pending({
  transfer,
  data,
  set,
  reload,
}: Omit<PartProps, 'at'> & { transfer: ShelterTransfer; at?: PartProps['at'] }) {
  const t = useTranslations('panel');
  const text = useAnimalText();
  const when = useWhen();
  const errorText = useErrorText();
  const [busy, setBusy] = useState<'accept' | 'reject'>();
  const [problem, setProblem] = useState<string>();
  const { sighting } = transfer;

  const answer = async (kind: 'accept' | 'reject') => {
    setBusy(kind);
    setProblem(undefined);
    try {
      const resolved = await (kind === 'accept'
        ? acceptTransfer(transfer.id, transfer.version)
        : rejectTransfer(transfer.id));
      set({
        ...data,
        transfers: data.transfers.map((each) => (each.id === resolved.id ? resolved : each)),
      });
      reload();
    } catch (error) {
      setProblem(errorText(error));
      setBusy(undefined);
      // What they were looking at is not what there is: they read it again.
      if (isContentChanged(error)) reload();
    }
  };

  return (
    <div className={styles.transfer}>
      {sighting.photo && (
        <Photo
          {...photoSource(sighting.photo)}
          alt={t('photoOf', { animal: text.summary(sighting) })}
          className={styles.large}
        />
      )}
      <p>
        <strong>{text.summary(sighting)}</strong>
        <span className={styles.muted}>
          {[
            sighting.areaLabel,
            t('takenWhen', { when: when.inline(sighting.occurredAt, sighting.location) }),
          ]
            .filter(Boolean)
            .join('. ')}
        </span>
      </p>
      {sighting.comment && <p>{sighting.comment}</p>}
      {transfer.confirmedBy.map((report) => (
        <p key={report.reportCode} className={styles.muted}>
          {t('alreadyTheirs', { name: report.reportName ?? report.reportCode })}
        </p>
      ))}
      <div className={styles.pair}>
        <Button
          loading={busy === 'accept'}
          icon={<Check weight="bold" aria-hidden="true" />}
          onClick={() => void answer('accept')}
        >
          {t('accept')}
        </Button>
        <Button
          variant="secondary"
          loading={busy === 'reject'}
          icon={<X weight="bold" aria-hidden="true" />}
          onClick={() => void answer('reject')}
        >
          {t('reject')}
        </Button>
      </div>
      <p role="alert" className={styles.error}>
        {problem}
      </p>
    </div>
  );
}

function History({ transfer }: { transfer: ShelterTransfer }) {
  const t = useTranslations('panel');
  const text = useAnimalText();
  const when = useWhen();

  return (
    <li>
      <span>{text.summary(transfer.sighting)}</span>
      <span className={styles.muted}>
        {t(`status.${transfer.status}`)}, {when.inline(transfer.resolvedAt ?? transfer.createdAt)}
        {transfer.handedOverByNote && `. ${transfer.handedOverByNote}`}
      </span>
    </li>
  );
}

/** Somebody left an animal that was already reported and cannot ask by themselves. */
function Handover({ shelter, shelterId, reload }: PartProps & { shelter: Shelter }) {
  const t = useTranslations('panel');
  const text = useAnimalText();
  const when = useWhen();
  const errorText = useErrorText();
  const load = useCallback(
    async (signal: AbortSignal) => {
      const { data } = await explore(
        { ...shelter.location, radiusKm: 50, type: 'in_custody' },
        { signal },
      );
      return data.filter(
        (card): card is ExploreCard & { type: 'IN_CUSTODY' } => card.type !== 'LOST',
      );
    },
    [shelter.location],
  );
  const near = useLoad(load);
  const [sightingId, setSightingId] = useState<string>();
  const [note, setNote] = useState('');
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [done, setDone] = useState(false);
  const [key] = useState(() => crypto.randomUUID());

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setAsked(true);
    setProblem(undefined);
    if (!sightingId || !note.trim()) return;
    setBusy(true);
    try {
      await handOver(shelterId, { sightingId, handedOverByNote: note.trim() }, key);
      setDone(true);
      reload();
    } catch (error) {
      setProblem(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <p role="status" className={styles.success}>
        {t('handedOver')}
      </p>
    );
  }

  return (
    <form className={styles.form} onSubmit={(event) => void submit(event)} noValidate>
      <p>{t('handoverLead')}</p>
      {near.error !== undefined && <p role="alert">{errorText(near.error)}</p>}
      {near.data?.length === 0 && <p>{t('handoverNone')}</p>}
      <fieldset className={styles.choices}>
        <legend className="visually-hidden">{t('which')}</legend>
        {near.data?.map((card) => (
          <label key={card.sightingId} className={styles.choice}>
            <input
              type="radio"
              name="handover"
              checked={sightingId === card.sightingId}
              onChange={() => setSightingId(card.sightingId)}
            />
            {card.photo && (
              <Photo {...photoSource(card.photo, 'thumb')} alt="" className={styles.thumb} />
            )}
            <span>
              {text.summary(card)}
              <span className={styles.muted}>
                {[card.areaLabel, when.inline(card.occurredAt, card.location)]
                  .filter(Boolean)
                  .join(', ')}
              </span>
            </span>
          </label>
        ))}
      </fieldset>
      <p role="alert" className={styles.error}>
        {asked && !sightingId && t('whichMissing')}
      </p>
      <TextField
        label={t('whoBrought')}
        hint={t('whoBroughtHint')}
        value={note}
        maxLength={300}
        error={asked && !note.trim() ? t('whoBroughtMissing') : undefined}
        onChange={(event) => setNote(event.target.value)}
      />
      <p role="alert" className={styles.error}>
        {problem}
      </p>
      <Button type="submit" loading={busy} icon={<HandHeart weight="bold" aria-hidden="true" />}>
        {t('record')}
      </Button>
    </form>
  );
}
