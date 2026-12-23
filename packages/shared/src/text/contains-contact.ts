import { hasPhoneNumber } from './phone.js';

const PROVIDERS = 'gmail|hotmail|outlook|yahoo|icloud|proton|protonmail|live|telefonica|movistar';
const COMMON_TLDS = 'com|es|net|org|info|cat|eu|gal|eus|io|me';

const EMAIL = new RegExp(
  `[\\w.+-]+\\s?@\\s?(?:[a-z0-9-]+(?:\\.[a-z0-9-]+)+|[a-z0-9-]+\\s?\\.\\s?(?:${COMMON_TLDS})\\b|(?:${PROVIDERS})\\b)`,
);

// "(arroba)", "[at]" and "name arroba domain punto com".
const BRACKETED_AT = /\s*[([{]\s*(?:arroba|at)\s*[)\]}]\s*/g;
const SPOKEN_AT = /\s+arroba\s+(?=[\w-]+\s*(?:\.|\s+punto\s+)\s*(?:com|es|net|org)\b)/g;
const SPOKEN_DOT = /\s+punto\s+(?=(?:com|es|net|org)\b)/g;

const URL_MARKERS = /https?:\/\/\S|\bwww(?:\.|\s+punto\s+)\S|\b(?:wa|t)\.me\/|\s+punto\s+com\b/i;

// A domain without "www". The ending has to be written all in one case, so that
// a missing space after a full stop ("negro.Es") is not read as an address.
const BARE_DOMAIN =
  /\b[a-z0-9-]{2,}(?:\.[a-z0-9-]+)*\.(com|net|org|info|es|cat|eu|gal|eus|io|ly|app|link)\b/gi;

function hasEmail(text: string): boolean {
  const written = text.replace(BRACKETED_AT, '@').replace(SPOKEN_AT, '@');
  return EMAIL.test(written.includes('@') ? written.replace(SPOKEN_DOT, '.') : written);
}

function hasUrl(text: string): boolean {
  if (URL_MARKERS.test(text)) return true;

  return [...text.matchAll(BARE_DOMAIN)].some((match) => {
    const [domain, ending = ''] = match;
    if (ending !== ending.toLowerCase() && domain !== domain.toUpperCase()) return false;
    // "es" is also a very common Spanish word: "el collar.es rojo".
    const rest = text.slice(match.index + domain.length);
    return ending.toLowerCase() !== 'es' || !/^\s+[a-z]/.test(rest);
  });
}

/**
 * Whether a public free text carries a phone number, an email address or a link.
 * Contact details have their own encrypted fields.
 */
export function containsContact(text: string): boolean {
  const plain = text
    // Ordinal signs would turn into letters below and glue numbers together.
    .replace(/[ºª°]/g, '|')
    .normalize('NFKD')
    // Accents, emoji keycaps and invisible characters.
    .replace(/[\p{M}\p{Cf}]/gu, '');
  const lower = plain.toLowerCase();

  return hasEmail(lower) || hasUrl(plain) || hasPhoneNumber(lower);
}
