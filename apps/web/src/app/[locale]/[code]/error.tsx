'use client';

import { ReportFailure } from '../../../features/report/ReportFailure';

export default function ReportError({ reset }: { reset: () => void }) {
  return <ReportFailure onRetry={reset} />;
}
