// Finding a guide or a question from what somebody types, which is seldom a word: it
// is what has happened to them, in a whole sentence.

export interface Entry {
  kind: 'guide' | 'question';
  title: string;
  text: string;
  href?: string;
  /** Other ways of saying it, which count as much as the title. */
  keywords?: string;
  /** Everything it says. */
  body?: string;
}

/** Without accents or capitals, so that nobody has to write them right. */
export const plain = (text: string): string =>
  text
    .normalize('NFD')
    .replaceAll(/\p{Diacritic}/gu, '')
    .toLowerCase();

const wordsOf = (text: string) => plain(text).match(/[a-z0-9]+/g) ?? [];

/**
 * `perdida` and `perdido`, or `devolver` and `devolverme`, begin alike: what is looked
 * for is how a word begins.
 */
const stem = (word: string) =>
  word.length > 4
    ? word.slice(0, Math.min(6, Math.max(4, word.length - 2)))
    : word.replace(/[aeo]s?$/, '');

export const MOST = 9;

/**
 * What answers best, first. It has to have at least half of the words that say
 * something: `ignored` are those that say nothing.
 */
export function search(entries: readonly Entry[], query: string, ignored: string): Entry[] {
  const empty = new Set(wordsOf(ignored));
  const stems = [
    ...new Set(
      wordsOf(query)
        .filter((word) => word.length > 1 && !empty.has(word))
        .map(stem),
    ),
  ];
  if (stems.length === 0) return [];

  const has = (words: string[], start: string) => words.some((word) => word.startsWith(start));
  return entries
    .map((entry) => {
      const head = wordsOf(`${entry.title} ${entry.keywords ?? ''}`);
      const all = [...head, ...wordsOf(`${entry.text} ${entry.body ?? ''}`)];
      const found = stems.filter((start) => has(all, start));
      const named = found.filter((start) => has(head, start));
      return { entry, found: found.length, worth: found.length + 2 * named.length };
    })
    .filter(({ found }) => found > 0 && found >= stems.length / 2)
    .sort((a, b) => b.worth - a.worth || b.found - a.found)
    .slice(0, MOST)
    .map(({ entry }) => entry);
}

/** Whether what is typed says something already. */
export const saysSomething = (query: string, ignored: string): boolean => {
  const empty = new Set(wordsOf(ignored));
  return wordsOf(query).some((word) => word.length > 1 && !empty.has(word));
};
