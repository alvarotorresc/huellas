// MapLibre needs WebGL. This stands in for the part of it that the map uses,
// with a flat projection that is easy to reason about.
import { vi } from 'vitest';

type Handler = (event?: object) => void;

interface Options {
  container: HTMLElement;
  center: [number, number];
  zoom: number;
  [key: string]: unknown;
}

export const fakeMaps: FakeMap[] = [];
export const behaviour = { throwOnCreate: false };

export const SIZE = { width: 800, height: 600 };

export class FakeMap {
  zoom: number;
  center: { lng: number; lat: number };
  removed = false;
  readonly handlers = new Map<string, Handler[]>();
  readonly data = new Map<string, unknown>();
  readonly touchZoomRotate = { disableRotation: vi.fn() };
  readonly keyboard = { disableRotation: vi.fn() };
  readonly addImage = vi.fn();
  readonly zoomIn = vi.fn();
  readonly zoomOut = vi.fn();
  readonly fitBounds = vi.fn();
  readonly easeTo = vi.fn((to: { center?: [number, number]; zoom?: number }) => {
    if (to.center) this.moveTo(to.center, to.zoom ?? this.zoom);
  });

  constructor(readonly options: Options) {
    if (behaviour.throwOnCreate) throw new Error('no WebGL');
    this.zoom = options.zoom;
    this.center = { lng: options.center[0], lat: options.center[1] };
    fakeMaps.push(this);
  }

  on(type: string, handler: Handler) {
    this.handlers.set(type, [...(this.handlers.get(type) ?? []), handler]);
  }

  fire(type: string, event: object = {}) {
    for (const handler of this.handlers.get(type) ?? []) handler(event);
  }

  moveTo([lng, lat]: [number, number], zoom: number) {
    this.center = { lng, lat };
    this.zoom = zoom;
    this.fire('move');
    this.fire('moveend');
  }

  private get scale() {
    return (512 * 2 ** this.zoom) / 360;
  }

  getZoom = () => this.zoom;
  getBounds = () => {
    const topLeft = this.unproject([0, 0]);
    const bottomRight = this.unproject([SIZE.width, SIZE.height]);
    return {
      getWest: () => topLeft.lng,
      getNorth: () => topLeft.lat,
      getEast: () => bottomRight.lng,
      getSouth: () => bottomRight.lat,
    };
  };
  getCenter = () => this.center;
  getContainer = () => ({ clientWidth: SIZE.width, clientHeight: SIZE.height });
  project = ([lng, lat]: [number, number]) => ({
    x: (lng - this.center.lng) * this.scale + SIZE.width / 2,
    y: (this.center.lat - lat) * this.scale + SIZE.height / 2,
  });
  unproject = ([x, y]: [number, number]) => ({
    lng: (x - SIZE.width / 2) / this.scale + this.center.lng,
    lat: this.center.lat - (y - SIZE.height / 2) / this.scale,
  });
  cameraForBounds = ([[west, south], [east, north]]: [[number, number], [number, number]]) => ({
    center: [(west + east) / 2, (south + north) / 2] as [number, number],
    zoom: this.zoom + 3,
  });
  getSource = (id: string) => ({ setData: (data: unknown) => this.data.set(id, data) });
  remove = () => {
    this.removed = true;
  };
}

class FakeMarker {
  constructor(private readonly options: { element: HTMLElement }) {}
  setLngLat() {
    return this;
  }
  addTo(map: FakeMap) {
    map.options.container.append(this.options.element);
    return this;
  }
  remove() {
    this.options.element.remove();
  }
}

export const fakeMaplibre = { Map: FakeMap, Marker: FakeMarker, setWorkerUrl: vi.fn() };
