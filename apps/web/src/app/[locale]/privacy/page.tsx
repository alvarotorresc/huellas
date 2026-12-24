import type { Metadata } from 'next';
import { LegalPage } from '../../../features/legal/LegalPage';
import { screenMetadata } from '../../../i18n/metadata';
import { localeFrom } from '../../locale';
import type { LocaleProps } from '../../locale';

export async function generateMetadata(props: LocaleProps): Promise<Metadata> {
  return screenMetadata(await localeFrom(props), 'privacy');
}

export default async function Page(props: LocaleProps) {
  await localeFrom(props);

  return <LegalPage document="privacy" />;
}
