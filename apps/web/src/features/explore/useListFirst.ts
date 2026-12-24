// The map is the heaviest thing on the screen, and whoever opens it came to see
// animals: it starts once the list and its first photos are there.
import { useEffect, useState } from 'react';
import type { RefObject } from 'react';

/** A list that does not come does not keep the map away any longer than this. */
export const LONGEST_WAIT_MS = 6000;
/** Nor do its photos, once it is there. */
export const PHOTO_WAIT_MS = 2500;
/** From a decoded photo to a painted one, with room to spare. */
export const PAINT_MS = 200;

interface Options {
  /** What holds the list. */
  screenRef: RefObject<HTMLElement | null>;
  /** The list has said what there is, or that it cannot say. */
  answered: boolean;
  /** How many photos of the list are in sight at once. */
  inSight: number;
}

/** Whether the map may start. */
export function useListFirst({ screenRef, answered, inSight }: Options): boolean {
  const [done, setDone] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDone(true), LONGEST_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (done || !answered) return;
    let left = false;
    let timer: ReturnType<typeof setTimeout>;
    const photos = [...(screenRef.current?.querySelectorAll<HTMLImageElement>('li img') ?? [])];
    // Decoded, not only downloaded. One that fails has nothing more to show.
    const shown = photos.slice(0, inSight).map((photo) => photo.decode?.().catch(() => undefined));
    const wait = new Promise((resolve) => (timer = setTimeout(resolve, PHOTO_WAIT_MS)));
    void Promise.race([Promise.all(shown), wait]).then(() => {
      if (left) return;
      clearTimeout(timer);
      // What comes next keeps a phone busy: the photos reach the screen first.
      timer = setTimeout(() => setDone(true), PAINT_MS);
    });
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [screenRef, answered, done, inSight]);

  return done;
}
