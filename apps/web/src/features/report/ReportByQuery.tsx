'use client';

// The public page inside the packaged app, which cannot have a page per code.
import type { PublicLostReport } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { ApiError } from '../../api/client';
import { lostReport } from '../../api/public';
import { LoadingList } from '../../ui/States';
import { useErrorText } from '../shell/useErrorText';
import { ReportFailure } from './ReportFailure';
import { Shell } from '../shell/Shell';
import { NotAvailable } from './ReportView';

type Loaded = { report: PublicLostReport } | { error: unknown };

export function ReportByQuery({ render }: { render: (report: PublicLostReport) => ReactNode }) {
  const t = useTranslations('report');
  const errorText = useErrorText();
  const code = useSearchParams().get('code') ?? '';
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded & { key: string }>();
  const key = `${code} ${attempt}`;

  useEffect(() => {
    const controller = new AbortController();
    lostReport(code, { signal: controller.signal }).then(
      (report) => setLoaded({ key, report }),
      (error: unknown) => {
        if (!controller.signal.aborted) setLoaded({ key, error });
      },
    );
    return () => controller.abort();
  }, [code, key]);

  const current = loaded?.key === key ? loaded : undefined;
  if (!current) {
    return (
      <Shell>
        <LoadingList message={t('loading')} count={2} />
      </Shell>
    );
  }
  if ('report' in current) return render(current.report);
  if (current.error instanceof ApiError && current.error.code === 'NOT_AVAILABLE') {
    return <NotAvailable />;
  }
  return (
    <ReportFailure detail={errorText(current.error)} onRetry={() => setAttempt((n) => n + 1)} />
  );
}
