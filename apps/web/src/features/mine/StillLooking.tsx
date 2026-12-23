'use client';

// Answering the reminder: one tap keeps the report open. Put away for lack of an
// answer, one tap brings it back.
import type { OwnerLostReport } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { renewReport, reopenReport } from '../../api/owner';
import { useFeedback } from '../../platform/FeedbackContext';
import { Button } from '../../ui/Button';
import { useErrorText } from '../shell/useErrorText';
import styles from './Mine.module.css';

interface Props {
  report: OwnerLostReport;
  onChange: (report: OwnerLostReport) => void;
}

export function StillLooking({ report, onChange }: Props) {
  const t = useTranslations('mine');
  const errorText = useErrorText();
  const { vibrate } = useFeedback();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<'renewed' | 'reopened'>();
  const [problem, setProblem] = useState<string>();
  const name = report.name ?? t('yourAnimal');
  const archived = report.status === 'ARCHIVED';
  const reminded = report.status === 'OPEN' && report.reminderCount > 0;

  if (done) {
    return (
      <p role="status" className={styles.kept}>
        {t(done, { name })}
      </p>
    );
  }
  if (!archived && !reminded) return null;

  const answer = async () => {
    setBusy(true);
    setProblem(undefined);
    try {
      const next = await (archived ? reopenReport(report.id) : renewReport(report.id));
      vibrate('success');
      setDone(archived ? 'reopened' : 'renewed');
      onChange(next);
    } catch (error) {
      setProblem(errorText(error));
      setBusy(false);
    }
  };

  return (
    <section className={styles.still} aria-labelledby="still-title">
      <h2 id="still-title">{t(archived ? 'archivedTitle' : 'stillTitle', { name })}</h2>
      <p>{t(archived ? 'archivedBody' : 'stillBody')}</p>
      <Button loading={busy} onClick={() => void answer()}>
        {t(archived ? 'reopen' : 'renew')}
      </Button>
      <p role="alert" className={styles.error}>
        {problem}
      </p>
    </section>
  );
}
