'use client';

// The report has not gone out. No drawing, no shaking: what happened, what is
// kept and what to press.
import { ArrowCounterClockwise, Cat, Dog } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ApiError } from '../../api/client';
import type { LossDraft } from '../../drafts/loss-draft';
import { Block, Question } from '../../ui/Block';
import { Button } from '../../ui/Button';
import { DraftCard } from '../../ui/DraftCard';
import { useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';
import styles from './Lost.module.css';
import type { Sending } from './useLossSend';

interface Props {
  error: ApiError;
  name: string;
  draft: LossDraft;
  sending: Sending | null;
  onRetry: () => void;
  onReview: () => void;
}

export function SendFailure({ error, name, draft, sending, onRetry, onReview }: Props) {
  const t = useTranslations('loss');
  const routes = useRoutes();
  const errorText = useErrorText();

  if (error.code === 'ANIMAL_HAS_OPEN_REPORT') {
    return (
      <>
        <Block>
          <Question title={t('openTitle', { name })}>{t('openBody')}</Question>
        </Block>
        <div className={styles.body}>
          <Link className={styles.action} href={routes.mine}>
            {t('seeReport')}
          </Link>
        </div>
      </>
    );
  }

  const Silhouette = draft.values.species === 'CAT' ? Cat : Dog;
  return (
    <>
      <div className={styles.failure}>
        <div role="alert">
          <h1>{t('failTitle')}</h1>
          <p>{error.offline ? t('failOffline') : errorText(error)}</p>
        </div>
        {draft.photo ? (
          <DraftCard
            photo={{ src: draft.photo.dataUrl }}
            title={name}
            note={t('notPublished')}
            failed
          />
        ) : (
          <p className={styles.kept}>
            <Silhouette weight="fill" aria-hidden="true" />
            {t('kept', { name })}
          </p>
        )}
      </div>
      <div className={styles.bottom}>
        <Button
          loading={sending !== null}
          loadingLabel={sending ? t(`sending.${sending}`) : undefined}
          icon={<ArrowCounterClockwise weight="bold" aria-hidden="true" />}
          onClick={onRetry}
        >
          {t('retry')}
        </Button>
        <Button variant="secondary" onClick={onReview}>
          {t('reviewData')}
        </Button>
      </div>
    </>
  );
}
