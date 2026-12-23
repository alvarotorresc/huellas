// The worked examples of the matching rules: a report about Toby, another about
// Nala, and what different people saw.
import { describe, expect, it } from 'vitest';
import { compareCandidates } from './candidates.js';
import { describeFilterFailure, describeMatch, describeSimilarSighting } from './describe.js';
import { hardFilters } from './filters.js';
import { isCriticalMatch, isSuggestion, scoreMatch } from './score.js';
import { HOME, hoursAfter, north, subject } from './subjects.fixtures.js';
import type { Subject } from './types.js';

const CHIP = '941000012345678';

const toby = subject({
  colors: ['BROWN', 'WHITE'],
  size: 'MEDIUM',
  coatLength: 'SHORT',
  sex: 'MALE',
  breedKey: 'mixed',
  collar: 'YES',
  collarColor: 'OTHER',
  marks: ['LIMPS'],
  chipNumber: CHIP,
});

// Where someone sees a dog from a bike, an hour after Toby got lost.
const bridge = { point: north(400), at: hoursAfter(1) };

// Nala got lost two days before that, 1.5 km away from the bridge.
const nala = subject({
  colors: ['BROWN'],
  size: 'MEDIUM',
  coatLength: 'SHORT',
  sex: 'FEMALE',
  collar: 'NO',
  point: north(1_500, bridge.point),
  at: hoursAfter(-47),
});

const glimpse = subject(bridge);
const betterLook = subject({
  ...bridge,
  colors: ['BROWN'],
  size: 'MEDIUM',
  collar: 'YES',
  collarColor: 'OTHER',
});

const inCustody = subject({
  colors: ['BROWN', 'WHITE'],
  size: 'MEDIUM',
  coatLength: 'MEDIUM',
  sex: 'MALE',
  collar: 'YES',
  collarColor: 'OTHER',
  marks: ['LIMPS'],
  point: north(300),
  at: hoursAfter(48),
});

const whiteDog = subject({
  colors: ['WHITE'],
  size: 'LARGE',
  coatLength: 'LONG',
  collar: 'NO',
  point: north(2_000),
  at: hoursAfter(5),
});

describe('worked examples', () => {
  it.each<[string, Subject, Subject, number, number]>([
    ['a sighting with only a photo', toby, glimpse, 45, 0],
    ['the same with size, colour and collar', toby, betterLook, 100, 60],
    ['that sighting against Nala', nala, betterLook, 68, 60],
    ['the dog taken home', toby, inCustody, 90, 90],
    ['the white dog of the draft', toby, whiteDog, 53, 70],
    ['the chip read at the vet', toby, { ...inCustody, chipNumber: CHIP }, 100, 0],
  ])('should score %s', (_case, report, sighting, score, points) => {
    expect(hardFilters(report, sighting)).toEqual([]);
    expect(scoreMatch(report, sighting)).toMatchObject({ score, pointsInPlay: points });
  });

  it('should not suggest the glimpse to the other report', () => {
    expect(scoreMatch(nala, glimpse).score).toBeNull();
    expect(isSuggestion(scoreMatch(nala, glimpse))).toBe(false);
  });

  it('should interrupt for the sure match only', () => {
    expect(isCriticalMatch(scoreMatch(toby, betterLook))).toBe(true);
    expect(isCriticalMatch(scoreMatch(nala, betterLook))).toBe(false);
    expect(isSuggestion(scoreMatch(nala, betterLook))).toBe(true);
    expect(isCriticalMatch(scoreMatch(toby, glimpse))).toBe(false);
  });

  it('should put Toby before Nala for whoever saw the dog', () => {
    const candidates = [nala, toby].map((report, index) => ({
      id: `${index}`,
      result: scoreMatch(report, betterLook),
      inCustody: false,
      occurredAt: betterLook.at,
      distanceMeters: 0,
    }));

    expect([...candidates].sort(compareCandidates).map(({ result }) => result.score)).toEqual([
      100, 68,
    ]);
  });

  it('should cap a sighting that only names the colour', () => {
    const brownInThePark = subject({ colors: ['BROWN'], point: north(2_000), at: hoursAfter(5) });

    expect(scoreMatch(toby, brownInThePark)).toMatchObject({ score: 55, pointsInPlay: 25 });
  });

  it.each([
    ['SHORT', 90],
    ['MEDIUM', 84],
  ] as const)('should score a dog held by a shelter with %s hair', (coatLength, score) => {
    const atShelter = subject({
      colors: ['BROWN'],
      size: 'MEDIUM',
      coatLength,
      sex: 'FEMALE',
      collar: 'NO',
      point: north(1_500, nala.point),
      at: hoursAfter(72, nala.at),
    });

    expect(scoreMatch(nala, atShelter)).toMatchObject({ score, pointsInPlay: 75 });
  });
});

describe('worked explanations', () => {
  it('should explain what agrees, what partly does, how far and how long', () => {
    expect(describeMatch(scoreMatch(toby, inCustody))).toBe(
      'Coinciden especie, colores, tamaño, collar, señas y sexo; el largo de pelo coincide en parte; a menos de 1 km; entre 1 y 3 días después.',
    );
  });

  // Attributes are always named from the heaviest to the lightest.
  it('should name the attributes in the same order every time', () => {
    expect(describeMatch(scoreMatch(toby, betterLook))).toBe(
      'Coinciden especie, colores, tamaño y collar; a menos de 1 km; el mismo día.',
    );
  });

  it('should only mention the chip when it matches', () => {
    const result = scoreMatch(toby, { ...inCustody, chipNumber: CHIP });

    expect(describeMatch(result, { animalName: 'Toby' })).toBe(
      'El chip coincide con el de la ficha de Toby.',
    );
  });

  it('should explain the sighting with nothing to compare', () => {
    expect(describeMatch(scoreMatch(toby, glimpse))).toBe(
      'Visto cerca y hace poco; sin más datos.',
    );
  });

  it.each([
    ['SPECIES', 'Este aviso es de un gato y tu anuncio es de un perro.'],
    ['BEFORE_LOSS', 'Este aviso es anterior a la hora en que lo perdiste.'],
    ['TOO_FAR', 'Este aviso está a más de 25 km de donde lo perdiste.'],
  ] as const)('should explain why a pair is ruled out: %s', (failure, sentence) => {
    expect(describeFilterFailure(failure, toby, subject({ species: 'CAT' }))).toBe(sentence);
  });

  it('should compare two sightings by their attributes only', () => {
    const confirmed = subject({ colors: ['BROWN', 'WHITE'], size: 'MEDIUM', collar: 'NO' });
    const other = { ...confirmed, point: north(500, HOME), at: hoursAfter(3) };

    expect(describeSimilarSighting(confirmed, other)).toBe(
      'Se parece al aviso que acabas de confirmar: mismos colores y tamaño, los dos sin collar.',
    );
  });
});
