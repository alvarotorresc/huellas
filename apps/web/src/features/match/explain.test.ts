import { describe, expect, it } from 'vitest';
import { reasonsOf } from './explain';

const reading = { locale: 'es' as const, name: 'Toby' };
const explanation = {
  minimal: false,
  matched: ['SIZE' as const, 'COLORS' as const],
  partial: ['COLLAR' as const],
  mismatched: ['COAT_LENGTH' as const],
  distanceBand: 'LT_1' as const,
  timeBand: 'SAME_DAY' as const,
};

describe('why a sighting was put in front of the owner', () => {
  it('should put what agrees and what does not apart', () => {
    expect(reasonsOf({ chip: null, score: 82, explanation }, reading)).toEqual({
      agrees: ['Coinciden especie, tamaño y colores', 'A menos de 1 km', 'El mismo día'],
      doubts: ['El collar coincide en parte', 'No coincide el largo de pelo'],
    });
  });

  it('should doubt what is far or was seen before the loss', () => {
    const far = {
      ...explanation,
      matched: [],
      partial: [],
      mismatched: [],
      distanceBand: 'GT_10' as const,
      timeBand: 'BEFORE' as const,
    };

    const { agrees, doubts } = reasonsOf(
      { chip: 'DIFFERENT', score: null, explanation: far },
      reading,
    );

    expect(agrees).toEqual([]);
    expect(doubts).toEqual([
      'El número de chip de este aviso no es el de tu animal.',
      'A más de 10 km',
      'Antes de que lo echaras en falta',
    ]);
  });

  it('should count a sighting of just before the loss in favour, not against', () => {
    // It has a score, so it is inside the hours of doubt about the moment of the loss.
    const justBefore = { ...explanation, timeBand: 'BEFORE' as const };

    const { agrees, doubts } = reasonsOf(
      { chip: null, score: 45, explanation: justBefore },
      reading,
    );

    expect(agrees).toContain('Visto poco antes de la hora de la pérdida: aún puede ser');
    expect(doubts.join()).not.toMatch(/antes/i);
  });

  it('should lead with the chip when it is the same', () => {
    expect(reasonsOf({ chip: 'SAME', score: 100, explanation: null }, reading).agrees).toEqual([
      'El chip coincide con el de la ficha de Toby.',
    ]);
  });
});
