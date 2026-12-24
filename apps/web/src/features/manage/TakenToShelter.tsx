'use client';

// Whoever has the animal says which shelter it was taken to. The shelter confirms
// that it arrived, and only then the sighting becomes theirs.
import type { AuthorSighting } from '@huellas/shared';
import { HandHeart, SealCheck } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { shelterDirectory } from '../../api/directory';
import { requestTransfer, sightingTransfers } from '../../api/transfers';
import { Button } from '../../ui/Button';
import { useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';
import styles from './Taken.module.css';

export function TakenToShelter({ sighting, token }: { sighting: AuthorSighting; token: string }) {
  const t = useTranslations('transfer');
  const routes = useRoutes();
  const [choosing, setChoosing] = useState(false);
  const [told, setTold] = useState<string>();
  // Only somebody who has it can have taken it anywhere.
  const holds = sighting.inCustody && !sighting.shelter && Boolean(sighting.location);
  // What was asked before survives a reload, and is not asked twice.
  const load = useCallback(
    (signal: AbortSignal) => sightingTransfers(sighting.id, token, signal),
    [sighting.id, token],
  );
  const asked = useLoad(holds ? load : null);
  const [latest] = asked.data ?? [];
  const waiting = told ?? (latest?.status === 'REQUESTED' ? latest.shelter.name : undefined);

  if (sighting.shelter) {
    return (
      <p className={styles.box}>
        {t('held')} <Link href={routes.shelter(sighting.shelter.id)}>{sighting.shelter.name}</Link>
      </p>
    );
  }
  // Nothing is offered until it is known whether something is already asked.
  if (!holds || (!asked.data && asked.error === undefined)) return null;
  if (waiting) {
    return (
      <p role="status" className={styles.told}>
        {t('told', { name: waiting })}
      </p>
    );
  }

  return (
    <section className={styles.box} aria-labelledby="taken-title">
      <h2 id="taken-title">{t('title')}</h2>
      {latest && latest.status !== 'ACCEPTED' && (
        <p>
          {t(latest.status === 'REJECTED' ? 'rejected' : 'expired', { name: latest.shelter.name })}
        </p>
      )}
      {choosing ? (
        <Chooser sighting={sighting} token={token} onTold={setTold} />
      ) : (
        <Button
          variant="secondary"
          icon={<HandHeart weight="bold" aria-hidden="true" />}
          onClick={() => setChoosing(true)}
        >
          {t('choose')}
        </Button>
      )}
    </section>
  );
}

function Chooser({
  sighting,
  token,
  onTold,
}: {
  sighting: AuthorSighting;
  token: string;
  onTold: (name: string) => void;
}) {
  const t = useTranslations('transfer');
  const errorText = useErrorText();
  const location = sighting.location!;
  const load = useCallback(
    async (signal: AbortSignal) => (await shelterDirectory(location, undefined, signal)).data,
    [location],
  );
  const { data, error, reload } = useLoad(load);
  const [chosen, setChosen] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const shelter = data?.find((each) => each.id === chosen);

  const send = async () => {
    if (!shelter) {
      setProblem(t('whichMissing'));
      return;
    }
    setBusy(true);
    setProblem(undefined);
    try {
      await requestTransfer(sighting.id, shelter.id, token);
      onTold(shelter.name);
    } catch (failure) {
      setProblem(errorText(failure));
      setBusy(false);
    }
  };

  if (!data) {
    return error === undefined ? (
      <p role="status">{t('searching')}</p>
    ) : (
      <>
        <p role="alert">{errorText(error)}</p>
        <Button variant="secondary" onClick={reload}>
          {t('retry')}
        </Button>
      </>
    );
  }
  if (data.length === 0) return <p>{t('none')}</p>;

  return (
    <>
      <fieldset className={styles.choices}>
        <legend className="visually-hidden">{t('title')}</legend>
        {data.slice(0, 10).map((each) => (
          <label key={each.id}>
            <input
              type="radio"
              name="shelter"
              checked={chosen === each.id}
              onChange={() => {
                setChosen(each.id);
                setProblem(undefined);
              }}
            />
            <span>
              <strong>{each.name}</strong>
              <span>
                <SealCheck weight="fill" aria-hidden="true" />
                {each.address}
              </span>
            </span>
          </label>
        ))}
      </fieldset>
      <p role="alert" className={styles.error}>
        {problem}
      </p>
      <Button loading={busy} onClick={() => void send()}>
        {shelter ? t('send', { name: shelter.name }) : t('sendNone')}
      </Button>
    </>
  );
}
