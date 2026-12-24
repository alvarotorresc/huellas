import type { Metadata } from 'next';
import { CreditsPage } from '../../../features/info/CreditsPage';
import { screenMetadata } from '../../../i18n/metadata';
import { localeFrom } from '../../locale';
import type { LocaleProps } from '../../locale';

export async function generateMetadata(props: LocaleProps): Promise<Metadata> {
  return screenMetadata(await localeFrom(props), 'credits');
}

export default async function Page(props: LocaleProps) {
  await localeFrom(props);

  return <CreditsPage />;
}
