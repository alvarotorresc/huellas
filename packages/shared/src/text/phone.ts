// Finds phone numbers however they are written, while leaving alone the other
// numbers people put in a description: dates, times, ages, weights and chips.

const UNITS = 'cero|uno|una|un|dos|tres|cuatro|cinco|seis|siete|ocho|nueve';
const TEENS =
  'diez|once|doce|trece|catorce|quince|dieciseis|diecisiete|dieciocho|diecinueve|veinte|veintiuno|veintiuna|veintiun|veintidos|veintitres|veinticuatro|veinticinco|veintiseis|veintisiete|veintiocho|veintinueve';
const TENS = 'treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa';
const HUNDREDS =
  'ciento|cien|(?:doscient|trescient|cuatrocient|quinient|seiscient|setecient|ochocient|novecient)(?:os|as)';

const BELOW_HUNDRED = `(?:(?:${TENS})(?:\\s+y\\s+(?:${UNITS}))?|${TEENS}|${UNITS})`;
const NUMBER_WORDS = new RegExp(
  `\\b(?:(?:${HUNDREDS})(?:\\s+${BELOW_HUNDRED})?|${BELOW_HUNDRED})\\b`,
  'g',
);
const ANY_WORD = `(?:${HUNDREDS}|${TENS}|${TEENS}|${UNITS})`;
const COMMA_BETWEEN_WORDS = new RegExp(`(?<=\\b${ANY_WORD})\\s*[,;]\\s*(?=${ANY_WORD}\\b)`, 'g');

const WORD_VALUES = new Map<string, number>();

function register(words: string, value: (index: number) => number) {
  words.split('|').forEach((word, index) => WORD_VALUES.set(word, value(index)));
}

register('cero|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve', (index) => index);
register('un|una', () => 1);
register(
  'diez|once|doce|trece|catorce|quince|dieciseis|diecisiete|dieciocho|diecinueve|veinte|veintiuno|veintidos|veintitres|veinticuatro|veinticinco|veintiseis|veintisiete|veintiocho|veintinueve',
  (index) => index + 10,
);
register('veintiun|veintiuna', () => 21);
register(TENS, (index) => (index + 3) * 10);
register('ciento|cien', () => 100);
[
  'doscient',
  'trescient',
  'cuatrocient',
  'quinient',
  'seiscient',
  'setecient',
  'ochocient',
  'novecient',
]
  .flatMap((stem, index) => [`${stem}os`, `${stem}as`].map((word) => [word, index] as const))
  .forEach(([word, index]) => WORD_VALUES.set(word, (index + 2) * 100));

/** "seiscientos doce, treinta y cuatro" becomes "612·34". */
function writeAsDigits(text: string): string {
  return text
    .replace(COMMA_BETWEEN_WORDS, '·')
    .replace(NUMBER_WORDS, (words) =>
      String(words.split(/\s+/).reduce((sum, word) => sum + (WORD_VALUES.get(word) ?? 0), 0)),
    )
    .replace(/(?<=\d)o+(?![a-z])|(?<![a-z])o+(?=\d)|(?<=\d)o+(?=\d)/g, (letters) =>
      '0'.repeat(letters.length),
    );
}

const DAY = '(?:0?[1-9]|[12]\\d|3[01])';
const MONTH = '(?:0?[1-9]|1[0-2])';
const YEAR = '(?:19|20)\\d\\d';
const TIME = '(?:[01]?\\d|2[0-3])[.:h][0-5]\\d';
// A date or a chip is not part of a longer chain of digits.
const NOT_AFTER = '(?<!\\d)(?<!\\d[./-])';
const NOT_BEFORE = '(?![./-]?\\d)';

const NOT_PHONES = [
  // 2026-12-23
  `${NOT_AFTER}${YEAR}-${MONTH}-${DAY}${NOT_BEFORE}`,
  // 23/12/2026, 23.12.2026, 23 12 2026
  `${NOT_AFTER}${DAY}([./ -])${MONTH}\\1${YEAR}${NOT_BEFORE}`,
  // 23-12-26
  `(?<!\\d[./ -])${NOT_AFTER}${DAY}([./-])${MONTH}\\2\\d\\d${NOT_BEFORE}`,
  // 23/12
  `${NOT_AFTER}${DAY}/${MONTH}${NOT_BEFORE}`,
  // 2020-2021
  `${NOT_AFTER}${YEAR}\\s*[-–—/]\\s*${YEAR}${NOT_BEFORE}`,
  // 18.00-19.30, 18h30, 18.30 h, 18:30
  `${NOT_AFTER}${TIME}\\s*[-–—]\\s*${TIME}${NOT_BEFORE}`,
  `(?<!\\d)${TIME}\\s*h(?:oras|s)?\\b`,
  '(?<!\\d)(?:[01]?\\d|2[0-3])h[0-5]\\d(?!\\d)',
  '(?<![\\d:])(?:[01]?\\d|2[0-3]):[0-5]\\d(?::[0-5]\\d)?(?![\\d:])',
  // A microchip has fifteen digits and no international prefix.
  '(?<![\\d+])(?!00)\\d{15}(?!\\d)',
  '(?<![\\d+])(?<!\\d[ .-])(?!00)\\d{3}([ .-])\\d{3}\\3\\d{3}\\3\\d{3}\\3\\d{3}(?![ .-]?\\d)',
  // The same, printed as country code and serial number, or grouped freely after "chip".
  '(?<![\\d+])(?<!\\d[ .-])(?:9\\d\\d|724)[ .-]\\d{12}(?![ .-]?\\d)',
  '(?<=\\b(?:micro)?chip\\b[^\\d|+]{0,20})(?!00)(?:\\d[ .-]?){14}\\d(?![ .-]?\\d)',
  // Older chips are shorter. Spanish phone numbers never start with 0 to 5.
  '(?<=\\b(?:micro)?chip\\b[^\\d|+]{0,20})(?!00)[0-5]\\d{8,13}(?!\\d)',
];

const NOT_PHONE = new RegExp(NOT_PHONES.join('|'), 'g');

// Up to four separators between two digits, or a single comma.
const DIGIT_CHAIN = /\d(?:(?:[\s.\-–—_·•*/\\()[\]+'"~=:]{0,4}|,)\d)*/g;
// Spanish numbers dictated in groups separated by commas: "612, 345, 678".
const COMMA_GROUPS = /(?<!\d)[6-9]\d\d(?:(?:[,;]?\s*\d{3}){2}|(?:[,;]?\s*\d\d){3})(?!\d)/;
const MINIMUM_DIGITS = 8;

/** Expects lower case text without accents. */
export function hasPhoneNumber(text: string): boolean {
  const numbers = writeAsDigits(text).replace(NOT_PHONE, '|');
  if (COMMA_GROUPS.test(numbers)) return true;

  return (numbers.match(DIGIT_CHAIN) ?? []).some(
    (chain) => chain.replace(/\D/g, '').length >= MINIMUM_DIGITS,
  );
}
