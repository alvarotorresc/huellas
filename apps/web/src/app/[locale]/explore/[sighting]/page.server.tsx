import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ExplorePage } from '../../../../features/explore/ExplorePage';
import { sightingMetadata } from '../../../../features/preview/metadata';
import { localeFrom } from '../../../locale';

interface Props {
  params: Promise<{ locale: string; sighting: string }>;
}

// The layout only allows its own languages; sightings are not known in advance.
export const dynamicParams = true;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return sightingMetadata(await localeFrom({ params }), (await params).sighting);
}

/**
 * The map with a sighting open, when it is the first thing somebody asks for: the same
 * screen and the same address, `explore?sighting=…`, which only from here can say to
 * a message what it is about. See `next-config.ts`.
 */
export default async function Page({ params }: Props) {
  await localeFrom({ params });

  return (
    <Suspense>
      <ExplorePage />
    </Suspense>
  );
}
