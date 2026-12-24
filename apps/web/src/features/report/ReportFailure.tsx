'use client';

import { useTranslations } from 'next-intl';
import { ErrorState } from '../../ui/States';
import { Shell } from '../shell/Shell';

export function ReportFailure({ onRetry, detail }: { onRetry: () => void; detail?: string }) {
  const t = useTranslations('report');

  return (
    <Shell>
      <ErrorState
        title={t('failedTitle')}
        body={detail ?? t('failedBody')}
        retryLabel={t('retry')}
        onRetry={onRetry}
      />
    </Shell>
  );
}
