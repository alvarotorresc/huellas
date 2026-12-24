import type { Metadata } from 'next';
import { HomeView } from '../../features/home/HomeView';
import { homeMetadata } from '../../i18n/metadata';
import { localeFrom } from '../locale';
import type { LocaleProps } from '../locale';

export async function generateMetadata(props: LocaleProps): Promise<Metadata> {
  return homeMetadata(await localeFrom(props));
}

export default async function LocalePage(props: LocaleProps) {
  await localeFrom(props);

  return <HomeView />;
}
