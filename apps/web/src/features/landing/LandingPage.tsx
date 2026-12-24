'use client';

import dynamic from 'next/dynamic';

// The session and the answer only exist in the browser.
export const LandingPage = dynamic(
  () => import('./NotificationLanding').then((module) => module.NotificationLanding),
  { ssr: false },
);
