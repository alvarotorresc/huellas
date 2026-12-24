// The map as the screens see it: what they give it, and buttons for what a finger
// would do on it. The real one has its own tests.
import type { LatLng } from '@huellas/shared';
import type { MapItem, MapViewport } from '../ui/map/MapView';

export const VIEWPORT: MapViewport = {
  center: { lat: 37.38, lng: -6 },
  zoom: 13,
  west: -6.03,
  south: 37.36,
  east: -5.97,
  north: 37.4,
};

export const POINTED: LatLng = { lat: 37.39, lng: -6.01 };

interface Props {
  label: string;
  items?: MapItem[];
  onSelect?: (id: string) => void;
  onSelectMany?: (ids: string[]) => void;
  onView?: (view: MapViewport) => void;
  onPick?: (center: LatLng, moved: { byPerson: boolean; zoom: number }) => void;
  focus?: { key: string };
  area?: { radiusMeters: number };
  hold?: boolean;
  className?: string;
}

export function MapView({ label, items = [], focus, area, hold, className, ...on }: Props) {
  return (
    <div
      role="group"
      className={className}
      aria-label={label}
      data-focus={focus?.key}
      data-area={area?.radiusMeters}
      data-hold={hold || undefined}
    >
      {items.map((item) => (
        <button key={item.id} type="button" onClick={() => on.onSelect?.(item.id)}>
          marker {item.name}
        </button>
      ))}
      {on.onView && (
        <button type="button" onClick={() => on.onView?.(VIEWPORT)}>
          move the map
        </button>
      )}
      {on.onSelectMany && (
        <button type="button" onClick={() => on.onSelectMany?.([])}>
          open the group
        </button>
      )}
      {on.onPick && (
        <>
          <button type="button" onClick={() => on.onPick?.(POINTED, { byPerson: true, zoom: 14 })}>
            point at the map
          </button>
          <button type="button" onClick={() => on.onPick?.(POINTED, { byPerson: true, zoom: 6 })}>
            point from far away
          </button>
          <button type="button" onClick={() => on.onPick?.(POINTED, { byPerson: false, zoom: 14 })}>
            fly there
          </button>
        </>
      )}
    </div>
  );
}
