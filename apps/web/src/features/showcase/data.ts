import type { LatLng } from '@huellas/shared';
import type { MapItem } from '../../ui/map/MapView';
import fixtures from './fixtures.json';
import { placeholder } from './placeholders';
import type { Animal } from './placeholders';

type Status = Exclude<MapItem['status'], 'shelter'>;

export const NEARBY = fixtures.nearby.map(({ animal, scene, lat, lng, status, sex, ...rest }) => ({
  ...rest,
  status: status as Status,
  sex: sex as 'MALE' | 'FEMALE',
  point: { lat, lng },
  photo: placeholder(animal as Animal, scene),
}));

export const TIMELINE: MapItem[] = fixtures.timeline.map(
  ({ animal, scene, lat, lng, status, time, ...rest }) => ({
    ...rest,
    tag: time,
    status: status as Status,
    point: { lat, lng },
    photo: placeholder(animal as Animal, scene),
  }),
);

/** The same points every time, so that captures and measures can be compared. */
function scatter(count: number): MapItem[] {
  let seed = 7;
  const random = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647;
  const statuses: Status[] = ['lost', 'seen', 'inCustody'];

  return Array.from({ length: count }, (_, i) => {
    const [lat, lng] = fixtures.cities[i % fixtures.cities.length] as [number, number];
    const point: LatLng = {
      lat: lat + (random() - 0.5) * 0.08,
      lng: lng + (random() - 0.5) * 0.1,
    };
    return {
      id: `spread-${i}`,
      status: statuses[i % 3]!,
      name: `${i + 1}`,
      point,
      photo: placeholder(i % 2 ? 'cat' : 'dog', i),
    };
  });
}

export const SPREAD: MapItem[] = [
  ...NEARBY.map(({ id, status, name, point, photo }) => ({ id, status, name, point, photo })),
  ...scatter(194),
];
