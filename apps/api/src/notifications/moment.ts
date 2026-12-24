// A moment as it is written in an email: read in the time of the place where it
// happened, since the Canary Islands run an hour behind the rest of the country.

interface Point {
  lat: number;
  lng: number;
}

const inCanaries = ({ lat, lng }: Point) =>
  lat >= 27.6 && lat <= 29.5 && lng >= -18.2 && lng <= -13.3;

/** `Martes 22 de diciembre, a las 19:20`. */
export function writtenMoment(moment: Date, point: Point | null): string {
  const timeZone = point && inCanaries(point) ? 'Atlantic/Canary' : 'Europe/Madrid';
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('es-ES', { timeZone, ...options }).format(moment);
  // The weekday comes with a comma that the sentence does not take.
  const day = format({ weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
  const time = format({ hour: 'numeric', minute: '2-digit', hourCycle: 'h23' });
  // Spanish says «a la» for one o'clock and «a las» for the rest.
  const article = /^0?1:/.test(time) ? 'la' : 'las';
  return `${day.charAt(0).toUpperCase()}${day.slice(1)}, a ${article} ${time}`;
}
