'use client';

import dynamic from 'next/dynamic';
import { Shell } from '../shell/Shell';

// The screen reads the device as it starts, so it has no server rendering.
const ExploreScreen = dynamic(
  () => import('./ExploreScreen').then((module) => module.ExploreScreen),
  { ssr: false },
);

export function ExplorePage() {
  return (
    <Shell current="explore" fill>
      <ExploreScreen />
    </Shell>
  );
}
