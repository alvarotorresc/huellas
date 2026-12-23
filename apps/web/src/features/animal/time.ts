// Moments are read in the time of the place where they happened: the Canary Islands
// run an hour behind the rest of the country.
import type { LatLng } from '@huellas/shared';
import { isInCanaries } from '../../ui/map/geometry';

export const timeZoneAt = (point?: LatLng | null): string =>
  point && isInCanaries(point) ? 'Atlantic/Canary' : 'Europe/Madrid';

const format = (date: Date, timeZone: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('es-ES', { timeZone, ...options }).format(date);

export interface Moment {
  /** `martes, 21 de diciembre`. */
  day: string;
  /** `18:30`. */
  time: string;
  /** Spanish says "a la" for one o'clock and "a las" for the rest. */
  oneOClock: 'one' | 'other';
}

export function momentText(iso: string, point?: LatLng | null): Moment {
  const date = new Date(iso);
  const timeZone = timeZoneAt(point);
  const time = format(date, timeZone, { hour: 'numeric', minute: '2-digit', hourCycle: 'h23' });
  return {
    day: format(date, timeZone, { weekday: 'long', day: 'numeric', month: 'long' }),
    time,
    oneOClock: /^0?1:/.test(time) ? 'one' : 'other',
  };
}

export type Recency = 'today' | 'yesterday' | 'week' | 'older';

/** How a list says when: `Hoy, 16:40`, `Ayer, 22:00`, `martes, 18:30`, `3 de marzo`. */
export function recencyText(iso: string, point?: LatLng | null, now = new Date()) {
  const date = new Date(iso);
  const timeZone = timeZoneAt(point);
  const dayNumber = (of: Date) =>
    Date.parse(
      format(of, timeZone, { year: 'numeric', month: '2-digit', day: '2-digit' })
        .split('/')
        .reverse()
        .join('-'),
    );
  const days = Math.round((dayNumber(now) - dayNumber(date)) / 86_400_000);
  const recency: Recency =
    days <= 0 ? 'today' : days === 1 ? 'yesterday' : days < 7 ? 'week' : 'older';

  return {
    recency,
    time: momentText(iso, point).time,
    weekday: format(date, timeZone, { weekday: 'long' }),
    date: format(date, timeZone, { day: 'numeric', month: 'long' }),
  };
}
