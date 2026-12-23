// Spanish words of the zone alerts that the shared texts do not have.
export const ZONE_TEXTS = {
  /** Several things that came in within a quarter of an hour. */
  grouped: {
    title: '{count} cosas nuevas cerca de ti',
    body: 'Perdidos: {lost}. Vistos: {seen}. En {zones}.',
  },
  /** What went over the daily limit, for whoever sets no quiet hours. */
  overflow: {
    title: 'Novedades cerca de ti',
    body: 'Lo que no cabía en las alertas del día. Perdidos: {lost}. Vistos: {seen}. En {zones}.',
  },
  /** Stands for the name of a lost animal that has none. */
  unnamed: { DOG: 'un perro', CAT: 'un gato' },
} as const;
