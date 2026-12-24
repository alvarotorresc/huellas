// Dates for decisions: the day and the time, as they are in Spain.
const format = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Madrid',
});

export const dateTime = (iso: string): string => format.format(new Date(iso));

/** Enough of an identifier to tell accounts apart on a screen. */
export const shortId = (id: string): string => id.slice(-8);
