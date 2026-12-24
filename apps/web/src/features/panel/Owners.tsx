'use client';

// Reports that may be about an animal of the shelter. Once an owner says it is
// theirs, the shelter has the animal in front of it and answers yes or no.
import type { ShelterMatch, ShelterSighting } from '@huellas/shared';
import { ArrowRight, Warning } from '@phosphor-icons/react/dist/ssr';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { answerClaim } from '../../api/panel';
import { Button } from '../../ui/Button';
import { MatchExplanation } from '../../ui/MatchExplanation';
import { Photo } from '../../ui/Photo';
import { useAnimalText, useWhen } from '../animal/describe';
import { photoSource } from '../animal/photo';
import { reasonsOf } from '../match/explain';
import { useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';
import type { PartProps } from './Intakes';
import styles from './Panel.module.css';
import { isHere } from './ShelterPanel';

/** Intakes with a report that may be theirs, those without an answer first. */
export function waitingOwners(intakes: ShelterSighting[]): ShelterSighting[] {
  return intakes
    .filter((intake) => isHere(intake) && (intake.matches?.length ?? 0) > 0)
    .sort((a, b) => Number(a.status === 'CONFIRMED') - Number(b.status === 'CONFIRMED'));
}

/** Somebody says an animal of the shelter is theirs and waits for the answer. */
export const claimWaiting = (intake: ShelterSighting): boolean =>
  intake.matches?.some((match) => match.claim?.state === 'REQUESTED') ?? false;

export function Owners({ data, shelterId, reload }: PartProps) {
  const t = useTranslations('panel');
  const text = useAnimalText();
  const when = useWhen();
  const list = waitingOwners(data.intakes);

  return (
    <div className={styles.section}>
      <header className={styles.head}>
        <h1>{t('tabs.owners')}</h1>
      </header>
      <p>{t('ownersLead')}</p>
      {list.length === 0 && <p>{t('noOwners')}</p>}
      <ul className={styles.cards}>
        {list.map((intake) => (
          <li key={intake.id} className={styles.card}>
            <div className={styles.ours}>
              {intake.photo && (
                <Photo {...photoSource(intake.photo, 'thumb')} alt="" className={styles.thumb} />
              )}
              <p>
                <strong>{text.summary(intake)}</strong>
                <span className={styles.muted}>
                  {t('takenWhen', { when: when.inline(intake.occurredAt, intake.location) })}
                </span>
              </p>
            </div>
            {intake.matches!.map((match) => (
              <MatchSummary
                key={match.report.code}
                match={match}
                claim={{ shelterId, sightingId: intake.id, onAnswered: reload }}
              />
            ))}
          </li>
        ))}
      </ul>
    </div>
  );
}

interface Claim {
  shelterId: string;
  sightingId: string;
  onAnswered: () => void;
}

export function MatchSummary({ match, claim }: { match: ShelterMatch; claim: Claim }) {
  const t = useTranslations('panel');
  const routes = useRoutes();
  const locale = useLocale();
  const text = useAnimalText();
  const when = useWhen();
  const { report, score, explanation, confirmed } = match;
  const name = report.name ?? text.titleOf(report);
  const [photo] = report.photos;
  const reasons = reasonsOf({ chip: null, score, explanation }, { locale, name });

  return (
    <article className={styles.match} aria-label={t('isIt', { name })}>
      <h2>{confirmed ? t('isTheirs', { name }) : t('isIt', { name })}</h2>
      <div className={styles.lost}>
        {photo && <Photo {...photoSource(photo, 'thumb')} alt="" className={styles.thumb} />}
        <p>
          <strong>{name}</strong>
          <span className={styles.muted}>
            {t('lostWhen', { when: when.inline(report.lostAt, report.location) })}
          </span>
        </p>
      </div>
      {score !== null && (
        <MatchExplanation score={score} hint={t(match.claim ? 'clueClaim' : 'clue')} {...reasons} />
      )}
      {match.claim ? (
        <Answer match={match} claim={claim} name={name} />
      ) : (
        <p>{t(confirmed ? 'confirmedNote' : 'ownerDecides')}</p>
      )}
      <Link href={routes.report(report.code)} className={styles.link}>
        {t('seeReport')}
        <ArrowRight weight="bold" aria-hidden="true" />
      </Link>
    </article>
  );
}

/** The two answers to "it is mine", each said twice, and the way to change one. */
function Answer({ match, claim, name }: { match: ShelterMatch; claim: Claim; name: string }) {
  const t = useTranslations('panel');
  const errorText = useErrorText();
  const { matchId, state, chipMatch } = match.claim!;
  const [chosen, setChosen] = useState<'accept' | 'reject'>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  const confirm = async () => {
    setBusy(true);
    setProblem(undefined);
    try {
      await answerClaim(claim.shelterId, claim.sightingId, matchId, chosen!);
      setChosen(undefined);
    } catch (error) {
      setProblem(errorText(error));
    } finally {
      setBusy(false);
      // Also after a refusal: the family may have taken it back meanwhile.
      claim.onAnswered();
    }
  };

  return (
    <div className={styles.answer}>
      {state === 'REQUESTED' && chipMatch && (
        <p className={styles.urgent}>
          <Warning weight="fill" aria-hidden="true" />
          {t('claim.chip')}
        </p>
      )}
      <p>
        <strong>{t(`claim.${state}`, { name })}</strong>
      </p>
      {chosen ? (
        <div className={styles.confirm}>
          <p>{t(`claim.${chosen}Effects`)}</p>
          <Button loading={busy} onClick={() => void confirm()}>
            {t(`claim.${chosen}Confirm`)}
          </Button>
          <Button variant="secondary" onClick={() => setChosen(undefined)}>
            {t('cancel')}
          </Button>
        </div>
      ) : (
        <div className={styles.answers}>
          {state !== 'ACCEPTED' && (
            <Button variant="secondary" onClick={() => setChosen('accept')}>
              {t(state === 'REQUESTED' ? 'claim.accept' : 'claim.changeToYes')}
            </Button>
          )}
          {state !== 'REJECTED' && (
            <Button
              variant={state === 'REQUESTED' ? 'secondary' : 'text'}
              onClick={() => setChosen('reject')}
            >
              {t(state === 'REQUESTED' ? 'claim.reject' : 'claim.changeToNo')}
            </Button>
          )}
        </div>
      )}
      <p role="alert" className={styles.error}>
        {problem}
      </p>
    </div>
  );
}
