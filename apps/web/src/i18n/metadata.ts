import { appConfig } from '@huellas/shared';
import type { Locale } from '@huellas/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

export async function homeMetadata(locale: Locale): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: 'meta' });

  return {
    metadataBase: new URL(`https://${appConfig.domain}`),
    title: appConfig.displayName,
    description: t('description'),
    alternates: { canonical: `/${locale}` },
  };
}
