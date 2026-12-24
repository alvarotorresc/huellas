// What a microchip reader shows. Two animals with the same number are taken to be
// the same one, so words and filler typed into the field must not pass.

/** ISO 11784: a country (001 to 899) or a manufacturer (900 to 998) and 12 digits. */
const ISO = /^(?!000|999)\d{15}$/;
/** Chips made before the standard: 9 digits, or 10 hexadecimal characters. */
const OLDER = /^(\d{9}|(?=.*\d)[\dA-F]{10})$/;

/** `1111…`, or counting up as somebody filling a field would. */
const isFiller = (value: string): boolean =>
  /^(.)\1+$/.test(value) || '01234567890123456789'.includes(value);

/** The number as it is stored, however it was grouped, or `null` if it is not one. */
export function parseChipNumber(input: string): string | null {
  const value = input.replace(/[\s.-]/g, '').toUpperCase();
  return (ISO.test(value) || OLDER.test(value)) && !isFiller(value) ? value : null;
}
