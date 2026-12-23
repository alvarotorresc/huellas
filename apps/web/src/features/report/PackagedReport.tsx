'use client';

import { ReportByQuery } from './ReportByQuery';
import { ReportView } from './ReportView';

export function PackagedReport() {
  return <ReportByQuery render={(report) => <ReportView report={report} />} />;
}
