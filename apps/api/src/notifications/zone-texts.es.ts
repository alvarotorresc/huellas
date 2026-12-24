// Spanish words of the zone alerts that the shared texts do not have.
import type { PushText } from '@huellas/shared';

const several = (title: string, body: string): PushText => ({ title, body, actions: ['Verlas'] });

export const ZONE_TEXTS = {
  /** Several things that came in within a quarter of an hour. */
  grouped: several(
    '{count} cosas nuevas cerca de ti',
    'Perdidos: {lost}. Vistos: {seen}. En {zones}.',
  ),
  /** What went over the daily limit, for whoever sets no quiet hours. */
  overflow: several(
    'Novedades cerca de ti',
    'Lo que no cabía en las alertas del día. Perdidos: {lost}. Vistos: {seen}. En {zones}.',
  ),
  /** Stands for the name of a lost animal that has none. */
  unnamed: { DOG: 'un perro', CAT: 'un gato' } as const,
  /** How the name of one of their zones is written among others. */
  quoted: '«{zone}»',
};
