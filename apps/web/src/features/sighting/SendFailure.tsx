'use client';

// It did not go out. No drawing, no shaking: what happened, what was kept, and
// the ways on.
import { useTranslations } from 'next-intl';
import type { ApiError } from '../../api/client';
import { Button } from '../../ui/Button';
import { ErrorState } from '../../ui/States';
import { useErrorText } from '../shell/useErrorText';
import styles from './Sighting.module.css';

interface Props {
  error: ApiError;
  sending: boolean;
  onRetry: () => void;
  onReview: (step: number) => void;
  /** For when the account has no room for another picture: the rest still goes. */
  onSendWithoutPhoto: () => void;
  /** The same answers, sent as another sighting. */
  onSendAnother: () => void;
  onDiscard: () => void;
}

export function SendFailure(props: Props) {
  const { error, sending, onRetry, onReview, onSendWithoutPhoto, onSendAnother } = props;
  const { onDiscard } = props;
  const t = useTranslations('sighting');
  const errorText = useErrorText();

  if (error.code === 'IDEMPOTENCY_KEY_REUSED') {
    return (
      <div className={styles.reused} role="alert" data-grave>
        <h1>{t('reusedTitle')}</h1>
        <p>{t('reusedBody')}</p>
        <Button onClick={onSendAnother} loading={sending} loadingLabel={t('sending')}>
          {t('sendAnother')}
        </Button>
        <Button variant="secondary" onClick={onDiscard}>
          {t('discard')}
        </Button>
      </div>
    );
  }

  const outside = error.code === 'OUTSIDE_ACTIVE_COUNTRY';
  const noRoom = error.code === 'PHOTO_LIMIT_REACHED';
  // Without a connection it goes on its own when the signal returns, and says so.
  const body = error.offline
    ? t('offline')
    : `${errorText(error)} ${t(error.uncertain ? 'failUncertain' : 'failKept')}`;

  return (
    <div className={styles.failure}>
      <ErrorState
        title={t('failTitle')}
        body={body}
        retryLabel={t(noRoom ? 'sendWithoutPhoto' : 'retry')}
        onRetry={noRoom ? onSendWithoutPhoto : onRetry}
        retrying={sending}
        retryingLabel={t('sending')}
      >
        <Button variant="secondary" onClick={() => onReview(outside ? 2 : 4)}>
          {t(outside ? 'changePlace' : 'review')}
        </Button>
      </ErrorState>
    </div>
  );
}
