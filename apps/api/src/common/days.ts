// Days are counted and shown in the time of the only country open today.
const calendar = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' });

/** The day of a moment, as `2026-12-23`. */
export const madridDay = (date: Date): string => calendar.format(date);
