import { Suspense } from 'react';
import { PackagedReport } from '../../../features/report/PackagedReport';
import { localeFrom } from '../../locale';
import type { LocaleProps } from '../../locale';

export default async function Page(props: LocaleProps) {
  await localeFrom(props);

  return (
    <Suspense>
      <PackagedReport />
    </Suspense>
  );
}
