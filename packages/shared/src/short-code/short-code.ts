/** Digits and letters without 0, 1, I, L and O, which are easy to confuse. */
export const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

export const SHORT_CODE_LENGTHS = [5, 6] as const;

// Bytes from this value on would make the first letters more likely.
const UNBIASED_LIMIT = 256 - (256 % ALPHABET.length);

const CODE = new RegExp(`^[${ALPHABET}]{${SHORT_CODE_LENGTHS[0]},${SHORT_CODE_LENGTHS[1]}}$`);

export function generateCode(
  randomBytes: (size: number) => Uint8Array,
  length: (typeof SHORT_CODE_LENGTHS)[number] = SHORT_CODE_LENGTHS[0],
): string {
  let code = '';
  while (code.length < length) {
    for (const byte of randomBytes(length - code.length)) {
      if (byte < UNBIASED_LIMIT) code += ALPHABET.charAt(byte % ALPHABET.length);
    }
  }
  return code;
}

/**
 * Reads what a person typed: any case, with or without the prefix. The prefix
 * has to be followed by a space or a hyphen, because it can also be part of a code.
 */
export function parseCode(input: string, prefix: string): string | null {
  const [first = '', ...rest] = input
    .trim()
    .toUpperCase()
    .split(/[\s\p{Pd}]+/u);
  const parts = rest.length > 0 && first === prefix.toUpperCase() ? rest : [first, ...rest];
  const [code = '', ...extra] = parts;

  return extra.length === 0 && CODE.test(code) ? code : null;
}

export function formatCode(code: string, prefix: string): string {
  return `${prefix}-${code}`;
}
