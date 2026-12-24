// Names and places are written by people, and a picture has one typeface and a fixed
// width: what it says is made to fit in both.

/** What the typeface can draw and a name can need. */
const DRAWABLE = /[ -~¡¿ªº·«»À-ÖØ-öø-ÿŒœ‘’“”–…]/;

/**
 * The text with only letters the typeface has: `ő` turns into `o`, an emoji goes.
 * Whatever were left would be asked for to a font service of others, by name.
 * `null` when there is nothing left to read.
 */
export function drawable(text: string | null): string | null {
  const drawn = Array.from((text ?? '').normalize('NFC'), (letter) =>
    DRAWABLE.test(letter)
      ? letter
      : /\s/.test(letter)
        ? ' '
        : Array.from(letter.normalize('NFKD'))
            .filter((part) => DRAWABLE.test(part))
            .join(''),
  )
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
  return /[\p{L}\p{N}]/u.test(drawn) ? drawn : null;
}

/** How wide a letter is on average, and a bit more, against its size. */
const LETTER = 0.58;

/** The largest size, up to `most`, at which the text takes no more than `lines`. */
export function fitting(text: string, width: number, most: number, lines: number): number {
  const longest = Math.max(...text.split(' ').map((word) => word.length));
  const perLine = (size: number) => width / (size * LETTER);
  let size = most;
  while (size > 40 && (perLine(size) < longest || perLine(size) * lines < text.length * 1.1)) {
    size -= 4;
  }
  return size;
}

export const capitalized = (text: string): string =>
  text.charAt(0).toLocaleUpperCase('es') + text.slice(1);
