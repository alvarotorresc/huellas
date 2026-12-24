'use client';

import { useSearchParams } from 'next/navigation';
import { ReportByQuery } from '../report/ReportByQuery';
import { PosterView } from './PosterView';

export function PackagedPoster() {
  const mono = useSearchParams().get('bn') === '1';
  return <ReportByQuery render={(report) => <PosterView report={report} mono={mono} />} />;
}
