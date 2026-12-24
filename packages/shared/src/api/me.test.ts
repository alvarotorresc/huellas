import { describe, expect, it } from 'vitest';
import { changeEmailSchema, updateMeSchema } from './me.js';

describe('changing the account', () => {
  it('should take any part, quiet hours that cross midnight included', () => {
    const changes = {
      quietHours: { startMinute: 1380, endMinute: 480 },
      preferences: { quietDigest: false },
    };

    expect(updateMeSchema.parse(changes)).toEqual(changes);
    expect(updateMeSchema.parse({ quietHours: null })).toEqual({ quietHours: null });
  });

  it.each([
    { quietHours: { startMinute: 60, endMinute: 60 } },
    { quietHours: { startMinute: 0, endMinute: 1440 } },
    { zoneAlertDailyCap: 11 },
    { isAdmin: true },
  ])('should refuse %o', (changes) => {
    expect(updateMeSchema.safeParse(changes).success).toBe(false);
  });

  it('should know a new address in lower case', () => {
    expect(changeEmailSchema.parse({ newEmail: 'New@Example.test' }).newEmail).toBe(
      'new@example.test',
    );
  });
});
