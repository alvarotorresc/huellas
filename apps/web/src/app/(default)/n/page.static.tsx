import { DEFAULT_LOCALE } from '@huellas/shared';
import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import { Suspense } from 'react';
import { screenMetadata } from '../../../i18n/metadata';
import { LandingByQuery } from '../../../native/LandingByQuery';

// `/n/{id}` inside the packaged app, which cannot have a page per notification.
export function generateMetadata(): Promise<Metadata> {
  return screenMetadata(DEFAULT_LOCALE, 'manage');
}

export default function Page() {
  setRequestLocale(DEFAULT_LOCALE);

  return (
    <Suspense>
      <LandingByQuery />
    </Suspense>
  );
}
