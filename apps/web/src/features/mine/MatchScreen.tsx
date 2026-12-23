'use client';

// One sighting and what to say about it. "It is mine" asks twice and shows the
// contact; the other two answers go at once and can be undone.
import type {
  MatchDecisionResult,
  OwnerLostReport,
  OwnerMatch,
  SuggestableField,
} from '@huellas/shared';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { applyMatchFields, decideMatch } from '../../api/owner';
import { TopBar } from '../../ui/Block';
import { Button } from '../../ui/Button';
import type { Decision } from '../../ui/DecisionButtons';
import { ErrorState, LoadingList } from '../../ui/States';
import { ToastRegion } from '../../ui/Toast';
import type { ToastMessage } from '../../ui/Toast';
import { placeOf } from '../match/explain';
import { MatchCard } from '../match/MatchCard';
import { useErrorText } from '../shell/useErrorText';
import { ContactSection } from './ContactSection';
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
  const match = matches?.find((each) => each.id === matchId);
  const name = report.name ?? t('yourAnimal');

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
      <div className={styles.body}>
        <p role="alert" className={styles.error}>
          {problem}
        </p>
        <MatchCard
          report={report}
          match={match}
          level="h1"
          canAccept={report.status === 'OPEN'}
          busy={busy}
          onDecide={(decision: Decision) => void decide(STATUS[decision])}
          onChange={() => void decide('PENDING')}
        >
          {match.status === 'ACCEPTED' && (
            <>
              <ContactSection match={match} given={result?.contact} />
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
                          {placeOf(each, locale) ?? t('sighting')}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <Button variant="secondary" onClick={onClose}>
                {t('alreadyHome', { name })}
              </Button>
              <Button variant="text" onClick={() => void decide('PENDING')}>
                {t('notMine', { name })}
              </Button>
            </>
          )}
        </MatchCard>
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
