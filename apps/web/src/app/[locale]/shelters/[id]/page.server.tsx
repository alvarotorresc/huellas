import { appConfig } from '@huellas/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { WEB_URL } from '../../../../api/config';
import { loadShelter } from '../../../../features/shelters/load';
import { ShelterView } from '../../../../features/shelters/ShelterView';
import { localeFrom } from '../../../locale';

interface Props {
  params: Promise<{ locale: string; id: string }>;
}

// The layout only allows its own languages; shelters are not known in advance.
export const dynamicParams = true;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const locale = await localeFrom({ params });
  const t = await getTranslations({ locale, namespace: 'shelters' });
  const page = await loadShelter(id);
  if (!page) return { title: t('goneTitle'), robots: { index: false } };
  const { name, description } = page.shelter;

  return {
    metadataBase: new URL(WEB_URL),
    title: `${name} · ${appConfig.displayName}`,
    description: description ?? t('metaDescription', { name, brand: appConfig.displayName }),
    alternates: { canonical: `/${locale}/shelters/${id}` },
  };
}

export default async function Page({ params }: Props) {
  const { id } = await params;
  await localeFrom({ params });

  return <ShelterView page={(await loadShelter(id)) ?? notFound()} />;
}
