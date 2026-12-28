'use client';

// One sighting and what to say about it. "It is mine" asks twice and shows the
// contact; the other two answers go at once and can be undone.
import type {
  MatchDecisionResult,
  OwnerLostReport,
  OwnerMatch,
  SuggestableField,
} from '@levy/shared';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { applyMatchFields, decideMatch } from '../../api/owner';
import { TopBar } from '../../ui/Block';
import { Button } from '../../ui/Button';
import type { Decision } from '../../ui/DecisionButtons';
import { ErrorState, LoadingList } from '../../ui/States';
import { ToastRegion } from '../../ui/Toast';
import type { ToastMessage } from '../../ui/Toast';
import { Complain } from '../complaints/Complain';
import { placeOf } from '../match/explain';
import { MatchCard } from '../match/MatchCard';
import { useWhen } from '../animal/describe';
import { useErrorText } from '../shell/useErrorText';
import { ContactSection, isReachable } from './ContactSection';
import styles from './Mine.module.css';

const STATUS = { accepted: 'ACCEPTED', rejected: 'REJECTED', unsure: 'UNSURE' } as const;

interface Props {
  report: OwnerLostReport;
  matches: OwnerMatch[] | undefined;
  error: unknown;
  matchId: string;
  onRetry: () => void;
  onMatches: (matches: OwnerMatch[]) => void;
  onBack: () => void;
  onClose: () => void;
  at: (query: string) => string;
}

export function MatchScreen({
  report,
  matches,
  error,
  matchId,
  onRetry,
  onMatches,
  onBack,
  onClose,
  at,
}: Props) {
  const t = useTranslations('mine');
  const decisions = useTranslations('status');
  const errorText = useErrorText();
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [result, setResult] = useState<MatchDecisionResult>();
  /** The sighting whose contact has been read. */
  const [reached, setReached] = useState<string>();
  const match = matches?.find((each) => each.id === matchId);
  const name = report.name ?? t('yourAnimal');
  const when = useWhen();
  const accepted = match?.status === 'ACCEPTED';
  /** An animal a shelter holds is asked for: it is theirs once the shelter says so. */
  const claim = accepted ? match.shelterClaim?.state : undefined;
  const reachable = result?.contact ? isReachable(result.contact) : reached === matchId;
  const reachRef = useRef<HTMLHeadingElement>(null);
  const problemRef = useRef<HTMLParagraphElement>(null);
  // Why an answer was not taken is said at the top, far from its button.
  useEffect(() => {
    if (problem) problemRef.current?.scrollIntoView?.({ block: 'center' });
  }, [problem]);
  // The answer that was expected comes into sight, wherever the screen was.
  useEffect(() => {
    if (!accepted) return;
    reachRef.current?.focus();
    window.scrollTo(0, 0);
  }, [accepted]);

  const replace = (next: OwnerMatch) =>
    onMatches(matches!.map((each) => (each.id === next.id ? next : each)));

  const decide = async (status: 'ACCEPTED' | 'REJECTED' | 'UNSURE' | 'PENDING') => {
    const before = match!;
    setProblem(undefined);
    setToast(null);
    setResult(undefined);
    // "No" and "not sure" show at once, whatever the signal; accepting waits.
    if (status !== 'ACCEPTED') replace({ ...before, status });
    else setBusy(true);
    try {
      const answer = await decideMatch(before.id, status);
      replace(answer.match);
      setResult(answer);
      if (status === 'REJECTED' || status === 'UNSURE') {
        setToast({
          id: `${before.id}-${status}`,
          message: t('marked', {
            status: decisions(status === 'REJECTED' ? 'rejected' : 'unsure'),
          }),
          actionLabel: t('undo'),
          onAction: () =>
            void decide(before.status === 'PENDING' ? 'PENDING' : (before.status as 'UNSURE')),
        });
      }
    } catch (failure) {
      replace(before);
      setProblem(errorText(failure));
    } finally {
      setBusy(false);
    }
  };

  if (!match) {
    return (
      <>
        <TopBar onBack={onBack} />
        {error !== undefined && !matches ? (
          <ErrorState
            title={t('sightingsFailed')}
            body={errorText(error)}
            retryLabel={t('retry')}
            onRetry={onRetry}
          />
        ) : matches ? (
          <p className={styles.body}>{t('gone')}</p>
        ) : (
          <LoadingList message={t('loading')} count={1} />
        )}
      </>
    );
  }

  const similar = (result?.similar ?? [])
    .map((sighting) => matches!.find((each) => each.sighting.id === sighting.id))
    .filter((each): each is OwnerMatch => each !== undefined && each.id !== match.id);

  return (
    <>
      <TopBar onBack={onBack} />
      <div className={styles.match}>
        <p ref={problemRef} role="alert" className={styles.error}>
          {problem}
        </p>
        {accepted && (
          <section className={styles.reach} aria-labelledby="reach-title">
            <h1 id="reach-title" ref={reachRef} tabIndex={-1}>
              {claim
                ? t(`claim.${claim}`, { name })
                : reachable
                  ? t('reachTitle')
                  : t('saidTitle', { name })}
            </h1>
            {claim && <p>{t(`claim.${claim}Body`, { name })}</p>}
            <ContactSection
              match={match}
              given={result?.contact}
              onReachable={() => setReached(match.id)}
            />
            {result?.suggestedFields && (
              <SuggestedFields matchId={match.id} fields={result.suggestedFields} />
            )}
            {similar.length > 0 && (
              <section className={styles.similar}>
                <h2>{t('similar')}</h2>
                <ul>
                  {similar.map((each) => (
                    <li key={each.id}>
                      <Link href={at(`&match=${each.id}`)}>
                        {placeOf(each, locale)
                          ? `${placeOf(each, locale)}, ${when.inline(each.sighting.occurredAt, each.sighting.location)}`
                          : when.short(each.sighting.occurredAt, each.sighting.location)}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {claim !== 'REJECTED' && (
              <Button variant="secondary" onClick={onClose}>
                {t('alreadyHome', { name })}
              </Button>
            )}
            <Button variant="text" onClick={() => void decide('PENDING')}>
              {t('notMine', { name })}
            </Button>
          </section>
        )}
        <div className={styles.compared}>
          <MatchCard
            report={report}
            match={match}
            level={accepted ? 'h2' : 'h1'}
            canAccept={report.status === 'OPEN'}
            withMap
            busy={busy}
            onDecide={(decision: Decision) => void decide(STATUS[decision])}
            onChange={() => void decide('PENDING')}
          />
          <Complain target={{ sightingId: match.sighting.id }} />
        </div>
      </div>
      <ToastRegion toast={toast} onDismiss={() => setToast(null)} />
    </>
  );
}

/** What the sighting knows and the report does not: offered, never written alone. */
function SuggestedFields({ matchId, fields }: { matchId: string; fields: SuggestableField[] }) {
  const t = useTranslations('mine');
  const errorText = useErrorText();
  const [state, setState] = useState<'offer' | 'busy' | 'done'>('offer');
  const [problem, setProblem] = useState<string>();

  const apply = async () => {
    setState('busy');
    try {
      await applyMatchFields(matchId, fields);
      setState('done');
    } catch (error) {
      setProblem(errorText(error));
      setState('offer');
    }
  };

  const names = new Intl.ListFormat('es').format(fields.map((field) => t(`field.${field}`)));

  return (
    <section className={styles.suggested}>
      {state === 'done' ? (
        <p role="status">{t('applied')}</p>
      ) : (
        <>
          <p>{t('suggested', { fields: names })}</p>
          <Button variant="secondary" loading={state === 'busy'} onClick={() => void apply()}>
            {t('apply')}
          </Button>
          <p role="alert" className={styles.error}>
            {problem}
          </p>
        </>
      )}
    </section>
  );
}
