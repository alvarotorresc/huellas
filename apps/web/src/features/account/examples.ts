// The invented animals that explain the web. Whoever draws one says it is an example.
import type { PhotoSource } from '../../ui/Photo';

const example = (name: string, x: number, y: number): PhotoSource => ({
  src: `/examples/${name}.webp`,
  focal: { x, y },
});

export const EXAMPLE_PHOTOS = {
  toby: example('toby-face', 0.45, 0.4),
  tobyFound: example('toby-found', 0.72, 0.4),
  tobySeen: example('toby-seen', 0.45, 0.4),
  nala: example('nala', 0.4, 0.3),
  misi: example('misi', 0.62, 0.55),
} as const;
