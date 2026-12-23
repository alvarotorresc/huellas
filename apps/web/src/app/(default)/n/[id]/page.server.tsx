import { DEFAULT_LOCALE } from '@huellas/shared';
import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import { LandingPage } from '../../../../features/landing/LandingPage';
import { screenMetadata } from '../../../../i18n/metadata';

// Where the links of the emails lead. The packaged app opens them natively.
export function generateMetadata(): Promise<Metadata> {
  return screenMetadata(DEFAULT_LOCALE, 'manage');
}

export default function Page() {
  setRequestLocale(DEFAULT_LOCALE);

  return <LandingPage />;
}
