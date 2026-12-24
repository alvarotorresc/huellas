import type { ExploreCard, MapPoint } from '@huellas/shared';
import { useAnimalText } from '../animal/describe';

export function useMarkerName() {
  const text = useAnimalText();

  return (found: ExploreCard | MapPoint) =>
    text.titleOf(
      { species: found.species, name: 'name' in found ? found.name : null },
      found.type === 'LOST' ? undefined : found.type,
    );
}
