import {
  animalSchema,
  createdSightingSchema,
  exploreCardSchema,
  publicLostReportSchema,
  publicSightingSchema,
} from '@huellas/shared';
import { describe, expect, it } from 'vitest';
import {
  animal,
  created,
  explanation,
  lostCard,
  openReport,
  publicSighting,
  seenCard,
} from './fixtures';

describe('fixtures', () => {
  it('should look like what the API answers', () => {
    expect(publicLostReportSchema.parse(openReport)).toBeTruthy();
    expect(animalSchema.parse(animal)).toBeTruthy();
    expect(exploreCardSchema.parse(lostCard)).toBeTruthy();
    expect(exploreCardSchema.parse(seenCard)).toBeTruthy();
    expect(publicSightingSchema.parse(publicSighting)).toBeTruthy();
    expect(
      createdSightingSchema.parse(
        created({ candidates: [{ report: openReport, score: 70, explanation }] }),
      ),
    ).toBeTruthy();
  });
});
