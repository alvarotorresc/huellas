import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { SightingPage } from '../../../features/sighting/SightingPage';
import { screenMetadata } from '../../../i18n/metadata';
import { localeFrom } from '../../locale';
import type { LocaleProps } from '../../locale';

export async function generateMetadata(props: LocaleProps): Promise<Metadata> {
  return screenMetadata(await localeFrom(props), 'sighting');
}

export default async function Page(props: LocaleProps) {
  const t = await getTranslations({ locale: await localeFrom(props), namespace: 'sighting' });

  return (
    <>
      <Suspense>
        <SightingPage />
      </Suspense>
      <noscript>
        <p className="noscript">{t('needsScript')}</p>
      </noscript>
    </>
  );
}
