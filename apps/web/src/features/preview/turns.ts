// Drawing a picture keeps the only thread of this server busy for a while, and holds a
// whole photo in memory. A few are drawn at a time and a few more wait: past that the
// answer is no, so that the pages are never the ones that wait.

/** Runs `work` when its turn comes, or gives `null` at once when too many wait. */
export type Turns = <Result>(work: () => Promise<Result>) => Promise<Result | null>;

export function turns(atOnce: number, most: number): Turns {
  let running = 0;
  const waiting: (() => void)[] = [];

  return async (work) => {
    if (running < atOnce) running += 1;
    else if (waiting.length >= most) return null;
    // The one that finishes hands its place over.
    else await new Promise<void>((resolve) => waiting.push(resolve));

    try {
      return await work();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else running -= 1;
    }
  };
}
