'use client';

import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';

const Landing = dynamic(
  () =>
    import('../features/landing/NotificationLanding').then((module) => module.NotificationLanding),
  { ssr: false },
);

export function LandingByQuery() {
  return <Landing id={useSearchParams().get('id') ?? ''} />;
}
