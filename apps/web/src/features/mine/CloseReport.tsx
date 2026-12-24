'use client';

// Closing, for either reason, weighing the same. Coming home is celebrated after;
// any other reason is said once, plainly, and nothing more.
import { HouseLine, XCircle } from '@phosphor-icons/react/dist/ssr';
import type { OwnerLostReport, OwnerMatch } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { closeReport } from '../../api/owner';
import { useFeedback } from '../../platform/FeedbackContext';
import { TopBar } from '../../ui/Block';
import { Button } from '../../ui/Button';
import { OptionCard } from '../../ui/OptionCard';
import { Photo } from '../../ui/Photo';
import { photoSource } from '../animal/photo';
import { useErrorText } from '../shell/useErrorText';
import styles from './Mine.module.css';

interface Props {
  report: OwnerLostReport;
  matches: OwnerMatch[];
  /** On the screen that confirms closing for another reason. */
  other: boolean;
  onOther: () => void;
  onKeep: () => void;
  onClosed: (report: OwnerLostReport) => void;
}

export function CloseReport({ report, matches, other, onOther, onKeep, onClosed }: Props) {
  const t = useTranslations('mine');
  const errorText = useErrorText();
  const feedback = useFeedback();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const name = report.name ?? t('yourAnimal');
  const [photo] = report.photos;

  const close = async (reason: 'FOUND' | 'OTHER') => {
    if (busy) return;
    if (reason === 'FOUND') feedback.prime?.();
    setBusy(true);
    setProblem(undefined);
    const resolving = matches.find((match) => match.status === 'ACCEPTED');
    try {
      onClosed(
        await closeReport(report.id, {
          reason,
          ...(reason === 'FOUND' && resolving && { resolvingMatchId: resolving.id }),
        }),
      );
    } catch (error) {
      setProblem(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  if (other) {
    return (
      <>
        <TopBar onBack={onKeep} />
        <div className={styles.plain} data-grave>
          <h1>{t('closeOtherTitle', { name })}</h1>
          <p>{t('closeOtherBody', { name })}</p>
          <p>{t('closeOtherNoReason')}</p>
        </div>
        <div className={styles.bottom}>
          <p role="alert" className={styles.error}>
            {problem}
          </p>
          <Button loading={busy} loadingLabel={t('closing')} onClick={() => void close('OTHER')}>
            {t('closeConfirm')}
          </Button>
          <Button variant="secondary" onClick={onKeep}>
            {t('keepOpen')}
          </Button>
        </div>
      </>
    );
  }

  return (
    <>
      <TopBar onBack={onKeep} />
      <div className={photo ? styles.closing : undefined}>
        {photo && <Photo {...photoSource(photo)} alt="" className={styles.farewell} />}
        <div>
          <div className={styles.plain} data-grave>
            <h1>{t('foundTitle', { name })}</h1>
            <p>{t('foundBody', { name })}</p>
          </div>
          <div className={styles.bottom}>
            <p role="alert" className={styles.error}>
              {problem}
            </p>
            <p role="status">{busy ? t('closing') : ''}</p>
            <OptionCard icon={HouseLine} title={t('yesHome')} onClick={() => void close('FOUND')} />
            <OptionCard icon={XCircle} title={t('noOther')} onClick={onOther} />
            <Button variant="text" onClick={onKeep}>
              {t('stillLooking')}
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}
