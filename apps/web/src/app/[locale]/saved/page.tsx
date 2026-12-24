import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SavedScreen } from '../../../features/saved/SavedScreen';
import { screenMetadata } from '../../../i18n/metadata';
import { localeFrom } from '../../locale';
import type { LocaleProps } from '../../locale';

export async function generateMetadata(props: LocaleProps): Promise<Metadata> {
  return screenMetadata(await localeFrom(props), 'saved');
}

export default async function Page(props: LocaleProps) {
  await localeFrom(props);

  return (
    <Suspense>
      <SavedScreen />
    </Suspense>
  );
}
