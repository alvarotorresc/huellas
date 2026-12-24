import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { PosterView } from '../../../../features/poster/PosterView';
import { requireReport } from '../../../../features/report/load';
import { localeFrom } from '../../../locale';

interface Props {
  params: Promise<{ locale: string; code: string }>;
  searchParams: Promise<{ bn?: string }>;
}

export const dynamicParams = true;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await localeFrom({ params });
  const t = await getTranslations({ locale, namespace: 'poster' });
  const report = await requireReport((await params).code);
  const name = report.state === 'CLOSED_OTHER' ? report.code : (report.name ?? report.code);

  // Printed to PDF, this is the name of the file.
  return { title: t('title', { name }), robots: { index: false } };
}

export default async function Page({ params, searchParams }: Props) {
  await localeFrom({ params });
  const report = await requireReport((await params).code);
  const { bn } = await searchParams;

  return <PosterView report={report} mono={bn === '1'} />;
}
