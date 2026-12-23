import { DEFAULT_LOCALE } from '@huellas/shared';
import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import { HomeView } from '../../features/home/HomeView';
import { homeMetadata } from '../../i18n/metadata';

// `/` is the entry point of the packaged app, which loads it for any path on a
// cold start.
export function generateMetadata(): Promise<Metadata> {
  return homeMetadata(DEFAULT_LOCALE);
}

export default function DefaultPage() {
  setRequestLocale(DEFAULT_LOCALE);

  return <HomeView />;
}
