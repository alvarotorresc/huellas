import type { PhotoSource } from '../../ui/Photo';

// The photos of the invented cases. Where each one comes from is written next to them,
// in `public/examples/README.md`, and on the page of credits.

export const EXAMPLES = {
  toby: { src: '/examples/toby.webp', focal: { x: 0.35, y: 0.4 } },
  tobyFace: { src: '/examples/toby-face.webp', focal: { x: 0.5, y: 0.45 } },
  tobySeen: { src: '/examples/toby-seen.webp', focal: { x: 0.45, y: 0.3 } },
  tobyFound: { src: '/examples/toby-found.webp', focal: { x: 0.7, y: 0.45 } },
  tobyHome: { src: '/examples/toby-home.webp', focal: { x: 0.12, y: 0.35 } },
  misi: { src: '/examples/misi.webp', focal: { x: 0.6, y: 0.4 } },
  nala: { src: '/examples/nala.webp', focal: { x: 0.5, y: 0.35 } },
} as const satisfies Record<string, PhotoSource>;

const commons = (file: string) => `https://commons.wikimedia.org/wiki/File:${file}`;

/** One for each original, whichever crops were made of it. */
export const CREDITS = [
  {
    key: 'toby',
    photo: EXAMPLES.toby,
    author: 'Judgefloro',
    href: commons('1757San_Rafael_Bulacan_Highway_Woodworks_13.jpg'),
  },
  {
    key: 'tobySeen',
    photo: EXAMPLES.tobySeen,
    author: 'Judgefloro',
    href: commons('1757San_Rafael_Bulacan_Highway_Woodworks_12.jpg'),
  },
  {
    key: 'tobyHome',
    photo: EXAMPLES.tobyHome,
    author: 'IsraeliEditor54',
    href: commons('Dog_In_Crate.jpg'),
  },
  {
    key: 'misi',
    photo: EXAMPLES.misi,
    author: 'StockyPics',
    href: commons('Kitty_looking_into_camera_(23446536729).jpg'),
  },
  {
    key: 'nala',
    photo: EXAMPLES.nala,
    author: 'Joselodos',
    href: commons('Dog_resting_on_the_grass.jpg'),
  },
] as const;
