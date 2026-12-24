import { describe, expect, it } from 'vitest';
import { expectNoPersonalData } from './public-response.js';
import type { PersonalData } from './public-response.js';

const home = { lat: 37.38412, lng: -6.00391 };
const data: PersonalData = {
  exactPoints: [home],
  secrets: ['+34612345678', 'ana@example.org', '941000000000001'],
};

const publicReport = {
  data: {
    id: '0192f3a1-7b1c-7abc-8def-123456789012',
    code: '7K2QX',
    name: 'Toby',
    chipLast4: '0001',
    hasPhone: true,
    lostAt: '2026-12-20T10:00:00.000Z',
    publishedOn: '2026-12-20',
    location: { lat: 37.3862, lng: -6.0061, radiusMeters: 500 },
    photos: [{ urls: { full: '/api/v1/media/0192f3a1-7b1c-7abc-8def-123456789012/original' } }],
    marksNote: 'Cojea desde los 2 años, pesa 14 kg.',
  },
};

describe('expectNoPersonalData', () => {
  it('should accept a public response', () => {
    expect(() => expectNoPersonalData(publicReport, data)).not.toThrow();
  });

  it('should accept the public contacts of a shelter', () => {
    const shelter = { publicPhone: '955 000 000', publicEmail: 'info@example.org' };

    expect(() =>
      expectNoPersonalData(shelter, { publicContacts: Object.values(shelter) }),
    ).not.toThrow();
  });

  it.each([
    ['a phone field', { phone: null }],
    ['an email field', { owner: { email: 'x' } }],
    ['a field named after the owner phone', { ownerPhone: 'x' }],
    ['an exact location', { exactLocation: {} }],
    ['the identifier of a user', { authorUserId: 'x' }],
    ['the whole chip number', { chipNumber: '1' }],
    ['a phone in a text', { comment: 'Llama al 699 887 766' }],
    ['an email in a text', { comment: 'bruno@example.org' }],
    ['the seeded phone written apart', { note: '612 34 56 78' }],
    ['the seeded email in a link', { url: 'https://example.org/?to=ANA@example.org' }],
    ['the seeded chip', { chip: '941000000000001' }],
    ['the exact point', { location: { ...home } }],
    ['a point a few metres from it', { location: { lat: 37.3842, lng: -6.00391 } }],
    ['one exact coordinate under another name', { y: home.lat }],
    ['the exact point in a text', { geo: 'POINT(-6.00391 37.38412)' }],
  ])('should fail on %s', (_case, leak) => {
    expect(() => expectNoPersonalData({ data: [leak] }, data)).toThrow('personal data');
  });
});
