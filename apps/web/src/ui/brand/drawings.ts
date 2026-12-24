// The drawing of the brand, as paths: the lying cat is the first letter. The same files
// are in `brand/`, at the root, for whoever needs them outside the code; a test keeps
// both alike. How to use them is in `BRAND.md`.
//
// Here are the small versions, which the header takes to every page; the ones to see large
// are apart, in `large.ts`, so that no page carries them for nothing.

/** Warm black and bone are only for the brand; coral is the one of the design. */
export const BLACK = '#1B0F13';
export const BONE = '#F6ECE7';
export const CORAL = '#FF937F';
export const WHITE = '#fff';

export interface Drawing {
  viewBox: string;
  /** The cat, from back to front: its paths and what each is painted with. */
  cat: readonly (readonly [d: string, fill: string])[];
  /** How far up the cat stands, so that its outline rests on the line of the letters. */
  lift: number;
  /** Where the first of the letters starts. */
  letters: number;
  ink: string;
}

/** The three letters after the cat, each with its distance to the first. */
export const LETTERS = [
  [
    0,
    'M26.4 .9C11.4 .9 1.5 -8.9 1.5 -24.5C1.5 -39.5 11.4 -50.4 26.4 -50.4C42 -50.4 51.3 -38.6 51.3 -24.8C51.3 -23.4 51.2 -22 51.1 -20.8Q50.9 -19.2 49.3 -19.2H18.8Q17.6 -19.2 18 -18C21.1 -11.7 31.9 -11.7 36.9 -16.3Q38 -17.4 39.3 -16.8L48.3 -12.2Q49.8 -11.4 48.9 -10C44.5 -3.4 36.3 .9 26.4 .9ZM18.8 -30.9H34.3Q35.4 -30.9 35 -31.8C33.6 -34.7 30.8 -36.6 26.6 -36.6C22.5 -36.6 19.5 -34.8 18.1 -31.8Q17.7 -30.9 18.8 -30.9Z',
  ],
  [
    50.2,
    'M1.3 -46.6A1.8 1.8 0 0 1 3 -49L17.2 -49A1.8 1.8 0 0 1 18.9 -47.7L25.7 -26A1.2 1.2 0 0 0 28 -26L34.8 -47.7A1.8 1.8 0 0 1 36.5 -49L50.3 -49A1.8 1.8 0 0 1 52 -46.6L36.3 -1.2A1.8 1.8 0 0 1 34.6 0L19.6 0A1.8 1.8 0 0 1 17.9 -1.2Z',
  ],
  [
    104.8,
    'M1.5 -46.5A1.8 1.8 0 0 1 3.1 -49L17.3 -49A1.8 1.8 0 0 1 19 -47.9L28.2 -26A1.2 1.2 0 0 0 30.4 -26L39.5 -47.9A1.8 1.8 0 0 1 41.2 -49L55.4 -49A1.8 1.8 0 0 1 57.1 -46.5L30.2 17.9A1.8 1.8 0 0 1 28.5 19L14.3 19A1.8 1.8 0 0 1 12.6 16.5L19.9 -.9A2.4 2.4 0 0 0 19.9 -2.7Z',
  ],
] as const;

/** The black of the cat on a light ground, the same at any size. */
export const BODY =
  'M13 0A9 9 0 0 1 4 -9L4 -30.48A130 130 0 0 0 -2.48 -71.01L-2.08 -69.78A8.6 8.6 0 0 1 3.62 -80.7L3.24 -80.59A8.6 8.6 0 0 1 14 -74.65L15.82 -68.08A147.2 147.2 0 0 1 21.2 -28.66L21.2 -27.5A8 8 0 0 0 29.2 -19.5L35.63 -19.5A3.5 3.5 0 0 0 39.13 -22.87L39.99 -45.92A3.4 3.4 0 0 1 46.27 -47.59L52.47 -37.65A3.5 3.5 0 0 0 55.44 -36L68.56 -36A3.5 3.5 0 0 0 71.53 -37.65L75.33 -43.75A1.2 1.2 0 0 1 76.5 -44.3L82.59 -43.53A1.2 1.2 0 0 1 83.63 -42.38L84.5 -15.48A15 15 0 0 1 69.51 0Z';

/** On white, coral and any light ground, under 40 px of height: with a larger face. */
export const ON_LIGHT_SMALL: Drawing = {
  viewBox: '-2.6 -81 252.1 100',
  lift: 0,
  letters: 87.4,
  ink: BLACK,
  cat: [
    [BODY, BLACK],
    [
      'M41.35 -22.52A9.4 9.4 0 0 1 58.25 -22.52A2.9 2.9 0 0 1 53.04 -19.98A3.6 3.6 0 0 0 46.56 -19.98A2.9 2.9 0 0 1 41.35 -22.52ZM65.75 -22.52A9.4 9.4 0 0 1 82.65 -22.52A2.9 2.9 0 0 1 77.44 -19.98A3.6 3.6 0 0 0 70.96 -19.98A2.9 2.9 0 0 1 65.75 -22.52Z',
      WHITE,
    ],
    [
      'M57.65 -13.3h8.7c2.55 0 3.6 2.55 1.95 4.35l-3.45 3.9c-1.65 1.88 -4.05 1.88 -5.7 0l-3.45 -3.9c-1.65 -1.8 -.6 -4.35 1.95 -4.35z',
      CORAL,
    ],
  ],
};

/** On charcoal and garnet, under 40 px: still a black cat, with an outline of the colour of
 * the letters. */
export const ON_DARK_SMALL: Drawing = {
  viewBox: '-7.8 -89.32 262.9 108.32',
  lift: -3.12,
  letters: 93,
  ink: BONE,
  cat: [
    [
      'M13 5.2A14.2 14.2 0 0 1 -1.2 -9L-1.2 -30.48A124.8 124.8 0 0 0 -7.42 -69.39L-7.02 -68.16A13.8 13.8 0 0 1 2.13 -85.68L1.75 -85.57A13.8 13.8 0 0 1 19.01 -76.05L20.83 -69.47A152.4 152.4 0 0 1 26.4 -28.66L26.4 -27.5A2.8 2.8 0 0 0 29.2 -24.7L33.41 -24.7A.6 .6 0 0 0 34.01 -25.28L34.79 -46.11A8.6 8.6 0 0 1 50.68 -50.34L56.21 -41.48A.6 .6 0 0 0 56.72 -41.2L67.28 -41.2A.6 .6 0 0 0 67.79 -41.48L72.68 -49.33A1.2 1.2 0 0 1 73.85 -49.88L87.64 -48.13A1.2 1.2 0 0 1 88.69 -46.98L89.7 -15.65A20.2 20.2 0 0 1 69.51 5.2Z',
      BONE,
    ],
    [
      'M13 -1.8A7.2 7.2 0 0 1 5.8 -9L5.8 -30.48A131.8 131.8 0 0 0 -.77 -71.57L-.37 -70.34A6.8 6.8 0 0 1 4.14 -78.98L3.76 -78.86A6.8 6.8 0 0 1 12.26 -74.17L14.09 -67.6A145.4 145.4 0 0 1 19.4 -28.66L19.4 -27.5A9.8 9.8 0 0 0 29.2 -17.7L35.63 -17.7A5.3 5.3 0 0 0 40.92 -22.8L41.79 -45.85A1.6 1.6 0 0 1 44.74 -46.64L50.95 -36.69A5.3 5.3 0 0 0 55.44 -34.2L68.56 -34.2A5.3 5.3 0 0 0 73.05 -36.69L76.25 -41.82A1.2 1.2 0 0 1 77.42 -42.37L80.84 -41.94A1.2 1.2 0 0 1 81.88 -40.79L82.7 -15.43A13.2 13.2 0 0 1 69.51 -1.8Z',
      BLACK,
    ],
    [
      'M42.83 -22.39A8.65 8.65 0 0 1 58.37 -22.39A2.65 2.65 0 0 1 53.61 -20.07A3.35 3.35 0 0 0 47.59 -20.07A2.65 2.65 0 0 1 42.83 -22.39ZM65.63 -22.39A8.65 8.65 0 0 1 81.17 -22.39A2.65 2.65 0 0 1 76.41 -20.07A3.35 3.35 0 0 0 70.39 -20.07A2.65 2.65 0 0 1 65.63 -22.39Z',
      BONE,
    ],
    [
      'M57.65 -13.6h8.7c2.55 0 3.6 2.55 1.95 4.35l-3.45 3.9c-1.65 1.88 -4.05 1.88 -5.7 0l-3.45 -3.9c-1.65 -1.8 -.6 -4.35 1.95 -4.35z',
      CORAL,
    ],
  ],
};
