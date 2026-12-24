import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AdminScreen } from '../../../features/admin/AdminScreen';
import { screenMetadata } from '../../../i18n/metadata';
import { localeFrom } from '../../locale';
import type { LocaleProps } from '../../locale';

export async function generateMetadata(props: LocaleProps): Promise<Metadata> {
  return screenMetadata(await localeFrom(props), 'admin');
}

export default async function Page(props: LocaleProps) {
  await localeFrom(props);

  return (
    <Suspense>
      <AdminScreen />
    </Suspense>
  );
}
