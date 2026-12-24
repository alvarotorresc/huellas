import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ZonesScreen } from '../../../features/zones/ZonesScreen';
import { screenMetadata } from '../../../i18n/metadata';
import { localeFrom } from '../../locale';
import type { LocaleProps } from '../../locale';

export async function generateMetadata(props: LocaleProps): Promise<Metadata> {
  return screenMetadata(await localeFrom(props), 'zones');
}

export default async function Page(props: LocaleProps) {
  await localeFrom(props);

  return (
    <Suspense>
      <ZonesScreen />
    </Suspense>
  );
}
