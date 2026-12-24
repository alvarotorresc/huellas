'use client';

// Sightings already there that could be the animal, before the report goes out.
// Nothing can be confirmed yet: that happens once it is published.
import { ArrowLeft, Megaphone } from '@phosphor-icons/react/dist/ssr';
import type { OwnerLostReport, OwnerMatch } from '@levy/shared';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { decideMatch } from '../../api/owner';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import type { Decision } from '../../ui/DecisionButtons';
import { MatchCard } from '../match/MatchCard';
import { useErrorText } from '../shell/useErrorText';
import { StepHead } from '../shell/FlowFrame';
import { Problem } from '../sighting/Problem';
import actions from '../sighting/StepForm.module.css';
import styles from './Lost.module.css';

const STATUS = { accepted: 'ACCEPTED', rejected: 'REJECTED', unsure: 'UNSURE' } as const;

interface Props {
  report: OwnerLostReport;
  matches: OwnerMatch[];
  onMatches: (matches: OwnerMatch[]) => void;
  sending: boolean;
  onPublish: () => void;
  onBack: () => void;
}

export function Review({ report, matches, onMatches, sending, onPublish, onBack }: Props) {
  const t = useTranslations('loss');
  const flow = useTranslations('flow');
  const errorText = useErrorText();
  const [problem, setProblem] = useState<string>();
  const name = report.name ?? t('yourAnimal');

  const decide = async (id: string, status: 'REJECTED' | 'UNSURE' | 'PENDING') => {
    setProblem(undefined);
    try {
      const { match } = await decideMatch(id, status);
      onMatches(matches.map((each) => (each.id === id ? match : each)));
    } catch (error) {
      setProblem(errorText(error));
    }
  };

  return (
    <>
      <StepHead title={t('reviewTitle')}>
        {t('reviewLead', { count: matches.length, name })}
      </StepHead>
      <div className={styles.body}>
        <p>{t('reviewCalm')}</p>
        <Problem>{problem}</Problem>
        {matches.map((match) => (
          <Card key={match.id}>
            <MatchCard
              report={report}
              match={match}
              canAccept={false}
              onDecide={(decision: Decision) =>
                void decide(match.id, decision === 'rejected' ? STATUS.rejected : STATUS.unsure)
              }
              onChange={() => void decide(match.id, 'PENDING')}
            />
          </Card>
        ))}
      </div>
      <div className={actions.actions}>
        <Button
          variant="secondary"
          inline
          icon={<ArrowLeft weight="bold" aria-hidden="true" />}
          onClick={onBack}
          data-back
        >
          {flow('back')}
        </Button>
        <Button
          loading={sending}
          loadingLabel={t('sending.publish')}
          icon={<Megaphone weight="bold" aria-hidden="true" />}
          onClick={onPublish}
        >
          {t('publishAfterReview')}
        </Button>
      </div>
    </>
  );
}
