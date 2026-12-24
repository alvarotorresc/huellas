'use client';

// A failure of the administration. The one that asks for the second factor is
// answered right here, and what was being done carries on.
import { useTranslations } from 'next-intl';
import { ApiError } from '../../api/client';
import { ErrorState } from '../../ui/States';
import { useErrorText } from '../shell/useErrorText';
import { SecondFactor } from './SecondFactor';

export const needsSecondFactor = (error: unknown): boolean =>
  error instanceof ApiError && error.code === 'SECOND_FACTOR_REQUIRED';

export function Failure({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const t = useTranslations('admin');
  const errorText = useErrorText();

  if (needsSecondFactor(error)) return <SecondFactor onDone={onRetry} />;
  return (
    <ErrorState
      title={t('failed')}
      body={errorText(error)}
      retryLabel={t('retry')}
      onRetry={onRetry}
    />
  );
}
