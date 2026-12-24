import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SheltersPage } from '../../../features/shelters/SheltersPage';
import { screenMetadata } from '../../../i18n/metadata';
import { localeFrom } from '../../locale';
import type { LocaleProps } from '../../locale';

export async function generateMetadata(props: LocaleProps): Promise<Metadata> {
  return screenMetadata(await localeFrom(props), 'shelters');
}

export default async function Page(props: LocaleProps) {
  await localeFrom(props);

  return (
    <Suspense>
      <SheltersPage />
    </Suspense>
  );
}
