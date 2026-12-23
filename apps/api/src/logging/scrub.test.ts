import { describe, expect, it } from 'vitest';
import { scrub } from './scrub.js';

describe('scrub', () => {
  it.each([
    ['Duplicate key ana.lopez+pets@example.org', 'Duplicate key [email]'],
    ['Call +34 612 345 678 today', 'Call [phone] today'],
    ['Call 612345678', 'Call [phone]'],
    ['Point 40.416775, -3.703790', 'Point [coordinate], [coordinate]'],
    ['postgresql://ana:pw@db:5432/app', 'postgresql://[credentials]@db:5432/app'],
  ])('should mask "%s"', (input, expected) => {
    expect(scrub(input)).toBe(expected);
  });

  it.each([
    'Request failed with status code 503',
    'Migration of 2026-12-23 applied in 1.5 seconds',
    'at check (file:///app/dist/health.js:12:34)',
    'id 550e8400-e29b-41d4-a716-446655440000',
  ])('should leave "%s" untouched', (input) => {
    expect(scrub(input)).toBe(input);
  });
});
