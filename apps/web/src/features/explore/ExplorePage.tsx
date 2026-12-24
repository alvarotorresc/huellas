'use client';

import { preconnect } from 'react-dom';
import { API_URL } from '../../api/config';
import { Shell } from '../shell/Shell';
import { useHydrated } from '../shell/useHydrated';
import { ExploreFrame } from './ExploreFrame';
import { ExploreScreen } from './ExploreScreen';

export function ExplorePage() {
  // The screen reads the device as it starts, so the server only draws its frame.
  // Its code is not split off: that would be one more trip before the list.
  const hydrated = useHydrated();
  // The list and its photos come from there, and only script asks for them, so
  // the browser cannot guess it.
  preconnect(API_URL, { crossOrigin: 'use-credentials' });

  return (
    <Shell current="explore" fill>
      {hydrated ? <ExploreScreen /> : <ExploreFrame />}
    </Shell>
  );
}
