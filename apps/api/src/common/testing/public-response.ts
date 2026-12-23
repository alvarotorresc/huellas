// For the tests of every route that answers somebody other than the owner of the
// data. It is not part of the build.
//
//   expectNoPersonalData(response.body, {
//     exactPoints: [home],
//     secrets: [ownerPhone, sighterEmail, chipNumber],
//   });
import { containsContact, distanceMeters } from '@huellas/shared';
import type { LatLng } from '@huellas/shared';
import { expect } from 'vitest';

export interface PersonalData {
  /** Exact points behind the response: none may appear in it, however written. */
  exactPoints?: LatLng[];
  /** Seeded phones, emails, names or chip numbers that must not appear anywhere. */
  secrets?: string[];
  /** Contacts that are public by design, such as those of a shelter. */
  publicContacts?: string[];
}

/** Names of fields that hold personal data. `publicPhone` and `publicEmail` do not match. */
const PRIVATE_KEY = /^(?!public|has)\w*(?:phone|email)|exact|chipnumber|userid$/i;

// A published zone is never closer than this to the point it stands for.
const EXACT_POINT_METERS = 20;

const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
// Identifiers, dates and addresses are full of digits and are not free text.
const NOT_FREE_TEXT =
  /^(?:[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}|\d{4}-\d\d-\d\d(?:T[\d:.]+(?:Z|[+-]\d\d:\d\d))?|(?:https?:\/\/|\/)\S*)$/i;

const digitsOf = (text: string) => text.replace(/\D/g, '');

function holds(text: string, secret: string): boolean {
  if (text.toLowerCase().includes(secret.toLowerCase())) return true;
  // A phone number written with other separators or without its prefix.
  const digits = digitsOf(secret);
  return /^[+\d\s().-]{9,}$/.test(secret) && digitsOf(text).includes(digits.slice(-9));
}

function findings(value: unknown, path: string, data: PersonalData): string[] {
  const points = data.exactPoints ?? [];

  if (typeof value === 'string') {
    if (data.publicContacts?.includes(value)) return [];
    const leaked =
      data.secrets?.some((secret) => holds(value, secret)) ||
      points.some((point) =>
        [point.lat, point.lng].some((degrees) => value.includes(degrees.toFixed(4))),
      ) ||
      (!NOT_FREE_TEXT.test(value) && (EMAIL.test(value) || containsContact(value)));
    return leaked ? [`${path}: ${value}`] : [];
  }

  if (typeof value === 'number') {
    const exact = points.some((point) =>
      [point.lat, point.lng].some((degrees) => Math.abs(degrees - value) < 1e-7),
    );
    const secret = data.secrets?.includes(String(value));
    return exact || secret ? [`${path}: ${value}`] : [];
  }

  if (typeof value !== 'object' || value === null) return [];

  const { lat, lng } = value as Partial<Record<'lat' | 'lng', unknown>>;
  const near =
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    points.some((point) => distanceMeters(point, { lat, lng }) < EXACT_POINT_METERS);

  return [
    ...(near ? [`${path}: exact point`] : []),
    ...Object.entries(value).flatMap(([key, child]) => {
      const childPath = path ? `${path}.${key}` : key;
      return PRIVATE_KEY.test(key)
        ? [`${childPath}: private field`]
        : findings(child, childPath, data);
    }),
  ];
}

/** Fails if a response carries a phone number, an email address or an exact point. */
export function expectNoPersonalData(body: unknown, data: PersonalData = {}): void {
  expect(findings(body, '', data), 'personal data in a public response').toEqual([]);
}
