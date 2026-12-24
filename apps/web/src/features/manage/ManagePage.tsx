'use client';

import dynamic from 'next/dynamic';

// The link is in the fragment of the address, which only the browser knows.
export const ManagePage = dynamic(
  () => import('./ManageSighting').then((module) => module.ManageSighting),
  { ssr: false },
);
