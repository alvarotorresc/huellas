import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ExplorePage } from '../../../features/explore/ExplorePage';
import { screenMetadata } from '../../../i18n/metadata';
import { localeFrom } from '../../locale';
import type { LocaleProps } from '../../locale';

export async function generateMetadata(props: LocaleProps): Promise<Metadata> {
  return screenMetadata(await localeFrom(props), 'explore');
}

export default async function Page(props: LocaleProps) {
  await localeFrom(props);

  return (
    <Suspense>
      <ExplorePage />
    </Suspense>
  );
}
