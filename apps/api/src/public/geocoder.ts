// Turns what a person types into places. The only piece that knows which service
// answers: CartoCiudad, the public geocoder of the Spanish administration. Queries
// are addresses, so they are never logged.
import { areaLabel } from '@huellas/shared';
import type { GeocodingSuggestion, LatLng } from '@huellas/shared';
import { z } from 'zod';
import { AppError } from '../common/app-error.js';

export const GEOCODER = Symbol('Geocoder');

export interface Geocoder {
  suggest(query: string): Promise<GeocodingSuggestion[]>;
  /** The town around a point, `null` when it cannot be told. Never fails. */
  areaAt(point: LatLng): Promise<string | null>;
}

export const CARTOCIUDAD_URL = 'https://www.cartociudad.es/geocoder/api/geocoder';

const HOUR_MS = 60 * 60 * 1000;

export interface GeocoderOptions {
  timeoutMs: number;
  ttlMs: number;
  maxEntries: number;
}

const DEFAULTS: GeocoderOptions = { timeoutMs: 3_000, ttlMs: 24 * HOUR_MS, maxEntries: 500 };
const SUGGESTIONS = 5;

const place = z.looseObject({
  id: z.string(),
  type: z.string(),
  address: z.string(),
  muni: z.string().nullish(),
  poblacion: z.string().nullish(),
  lat: z.number().nullish(),
  lng: z.number().nullish(),
});
type Place = z.infer<typeof place>;

const coordinates = z.looseObject({ lat: z.number(), lng: z.number() });

const surroundings = z.looseObject({ muni: z.string().nullish(), poblacion: z.string().nullish() });

/** Streets and towns come without coordinates, which a second request gives. */
const located = (point: { lat?: number | null; lng?: number | null }) =>
  typeof point.lat === 'number' && typeof point.lng === 'number' && (point.lat || point.lng);

const nameOfArea = ({ poblacion, muni }: z.infer<typeof surroundings>): string | null => {
  for (const name of [poblacion, muni]) {
    const parsed = areaLabel.safeParse(name ?? null);
    if (parsed.success && parsed.data) return parsed.data;
  }
  return null;
};

export class CartoCiudadGeocoder implements Geocoder {
  private readonly cache = new Map<string, { at: number; found: GeocodingSuggestion[] }>();
  private readonly options: GeocoderOptions;

  constructor(
    private readonly url: string,
    options: Partial<GeocoderOptions> = {},
  ) {
    this.options = { ...DEFAULTS, ...options };
  }

  async suggest(query: string): Promise<GeocodingSuggestion[]> {
    const key = query.toLowerCase().replace(/\s+/g, ' ');
    const cached = this.cache.get(key);
    if (cached && Date.now() - cached.at < this.options.ttlMs) return cached.found;

    let candidates: Place[];
    try {
      candidates = z
        .array(place)
        .parse(await this.get('candidates', { q: query, limit: String(SUGGESTIONS) }))
        .slice(0, SUGGESTIONS);
    } catch {
      throw new AppError('GEOCODING_UNAVAILABLE', 503);
    }
    const resolved = await Promise.all(candidates.map((candidate) => this.locate(candidate)));
    const found = resolved.filter((suggestion) => suggestion !== null);

    this.remember(key, found);
    return found;
  }

  /** Publishing waits for it, so it gives up sooner than a search. */
  async areaAt({ lat, lng }: LatLng): Promise<string | null> {
    try {
      const found = await this.get(
        'reverseGeocode',
        { lat: String(lat), lon: String(lng) },
        Math.min(this.options.timeoutMs, 2_000),
      );
      return nameOfArea(surroundings.parse(found));
    } catch {
      return null;
    }
  }

  private async locate(candidate: Place): Promise<GeocodingSuggestion | null> {
    let point: { lat?: number | null; lng?: number | null } = candidate;
    if (!located(point)) {
      try {
        const { id, type } = candidate;
        point = coordinates.parse(await this.get('find', { id, type }));
      } catch {
        return null;
      }
    }
    if (!located(point)) return null;
    return {
      label: candidate.address,
      areaLabel: nameOfArea(candidate),
      lat: point.lat!,
      lng: point.lng!,
    };
  }

  private async get(
    path: string,
    params: Record<string, string>,
    timeoutMs = this.options.timeoutMs,
  ): Promise<unknown> {
    const address = `${this.url}/${path}?${new URLSearchParams(params).toString()}`;
    const response = await fetch(address, {
      signal: AbortSignal.timeout(timeoutMs),
      redirect: 'error',
    });
    if (!response.ok) throw new Error(`Geocoder answered ${response.status}`);
    return response.json();
  }

  /** Oldest first out, so that the memory it takes is bounded. */
  private remember(key: string, found: GeocodingSuggestion[]): void {
    this.cache.delete(key);
    this.cache.set(key, { at: Date.now(), found });
    if (this.cache.size > this.options.maxEntries) {
      this.cache.delete(this.cache.keys().next().value!);
    }
  }
}
