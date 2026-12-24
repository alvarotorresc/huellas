import type { Metadata } from 'next';
import { loadReport, requireReport } from '../../../features/report/load';
import { reportMetadata } from '../../../features/report/metadata';
import { ReportView } from '../../../features/report/ReportView';
import { localeFrom } from '../../locale';

interface Props {
  params: Promise<{ locale: string; code: string }>;
}

// The layout only allows its own languages; codes are not known in advance.
export const dynamicParams = true;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await params;
  return reportMetadata(await localeFrom({ params }), await loadReport(code));
}

export default async function Page({ params }: Props) {
  const { code } = await params;
  await localeFrom({ params });

  return <ReportView report={await requireReport(code)} />;
}
