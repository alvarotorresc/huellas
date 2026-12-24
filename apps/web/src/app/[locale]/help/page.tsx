import type { Metadata } from 'next';
import { HelpPage } from '../../../features/info/HelpPage';
import { readingMetadata } from '../../../i18n/metadata';
import { localeFrom } from '../../locale';
import type { LocaleProps } from '../../locale';

export async function generateMetadata(props: LocaleProps): Promise<Metadata> {
  return readingMetadata(await localeFrom(props), 'help');
}

export default async function Page(props: LocaleProps) {
  await localeFrom(props);

  return <HelpPage />;
}
