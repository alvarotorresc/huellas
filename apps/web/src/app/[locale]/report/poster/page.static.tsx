import { Suspense } from 'react';
import { PackagedPoster } from '../../../../features/poster/PackagedPoster';
import { localeFrom } from '../../../locale';
import type { LocaleProps } from '../../../locale';

export default async function Page(props: LocaleProps) {
  await localeFrom(props);

  return (
    <Suspense>
      <PackagedPoster />
    </Suspense>
  );
}
