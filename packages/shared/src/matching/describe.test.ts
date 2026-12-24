import { describe, expect, it } from 'vitest';
import { describeMatch, describeSimilarSighting } from './describe.js';
import { scoreMatch } from './score.js';
import { hoursAfter, north, subject } from './subjects.fixtures.js';
import type { Traits } from './types.js';

const describePair = (report: Partial<Traits>, sighting: Partial<Traits>, overrides = {}) =>
  describeMatch(scoreMatch(subject(report), subject({ ...sighting, ...overrides })));

describe('describeMatch', () => {
  it('should name several partial and mismatched attributes', () => {
    const sentence = describePair(
      { size: 'SMALL', coatLength: 'SHORT', sex: 'MALE', marks: ['LIMPS', 'TORN_EAR'] },
      { size: 'MEDIUM', coatLength: 'LONG', sex: 'FEMALE', marks: ['LIMPS'] },
    );

    expect(sentence).toBe(
      'Coincide la especie; el tamaño y las señas coinciden en parte; no coinciden el largo de pelo y el sexo; a menos de 1 km; el mismo día.',
    );
  });

  it('should agree in number with a single plural or singular attribute', () => {
    expect(describePair({ colors: ['BROWN'] }, { colors: ['TAN'] })).toContain(
      'los colores coinciden en parte',
    );
    expect(describePair({ size: 'SMALL' }, { size: 'LARGE' })).toContain('no coincide el tamaño');
    expect(describePair({ size: 'SMALL' }, { size: 'MEDIUM' })).toContain(
      'el tamaño coincide en parte',
    );
  });

  it('should use the range of the distance and of the time', () => {
    const sentence = describePair(
      { sex: 'MALE' },
      { sex: 'MALE' },
      {
        point: north(4_000),
        at: hoursAfter(-2),
      },
    );

    expect(sentence).toBe(
      'Coinciden especie y sexo; entre 3 y 5 km; visto poco antes de la hora de la pérdida: aún puede ser.',
    );
  });

  it('should say first that the chip is another one', () => {
    expect(describePair({ chipNumber: '941000012345678' }, { chipNumber: '941000099999999' })).toBe(
      'El número de chip de este aviso no es el de tu animal. Visto cerca y hace poco; sin más datos.',
    );
  });

  it('should not need a name for the chip', () => {
    const chip = { chipNumber: '941000012345678' };

    expect(describePair(chip, chip)).toBe('El número de chip coincide.');
  });

  it('should explain why a sighting with nothing to compare is not scored', () => {
    expect(describePair({}, {}, { point: north(3_000) })).toContain(
      'no dice nada que se pueda comparar',
    );
  });

  it('should leave ruled out pairs to the filter texts', () => {
    expect(describePair({}, {}, { species: 'CAT' })).toBeNull();
  });
});

describe('describeSimilarSighting', () => {
  const describeBoth = (both: Partial<Traits>, other: Partial<Traits> = {}) =>
    describeSimilarSighting(subject(both), subject({ ...both, ...other }));
  const intro = 'Se parece al aviso que acabas de confirmar: ';

  it.each<[Partial<Traits>, string]>([
    [{ colors: ['BLACK'] }, 'mismo color.'],
    [{ size: 'SMALL', sex: 'MALE' }, 'mismo tamaño y sexo.'],
    [
      { coatLength: 'LONG', breedKey: 'beagle', marks: ['LIMPS'] },
      'mismo largo de pelo, raza y señas.',
    ],
    [{ breedKey: 'beagle' }, 'misma raza.'],
    [{ marks: ['LIMPS'] }, 'mismas señas.'],
    [{ collar: 'NO' }, 'los dos sin collar.'],
    [{ collar: 'YES' }, 'los dos con collar.'],
    [{ collar: 'YES', collarColor: 'GREY' }, 'los dos con collar del mismo color.'],
  ])('should name what %j shares', (traits, ending) => {
    expect(describeBoth(traits)).toBe(`${intro}${ending}`);
  });

  it.each<[Partial<Traits>, Partial<Traits>]>([
    [{}, {}],
    [{ colors: ['BLACK'] }, { colors: ['BLACK', 'WHITE'] }],
    [{ size: 'SMALL' }, { size: 'LARGE' }],
    [{ marks: ['LIMPS'] }, { marks: ['TORN_EAR'] }],
    [{ collar: 'YES' }, { collar: 'NO' }],
  ])('should say nothing when %j and %j share nothing', (both, other) => {
    expect(describeBoth(both, other)).toBeNull();
  });
});
