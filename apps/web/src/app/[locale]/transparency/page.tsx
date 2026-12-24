import type { Metadata } from 'next';
import { TransparencyPage } from '../../../features/info/TransparencyPage';
import { readingMetadata } from '../../../i18n/metadata';
import { localeFrom } from '../../locale';
import type { LocaleProps } from '../../locale';

export async function generateMetadata(props: LocaleProps): Promise<Metadata> {
  return readingMetadata(await localeFrom(props), 'transparency');
}

export default async function Page(props: LocaleProps) {
  await localeFrom(props);

  return <TransparencyPage />;
}
