import { describe, expect, it } from 'vitest';
import { violatedConstraint } from './constraint-errors.js';

function prismaError(originalCode: string, originalMessage: string) {
  return Object.assign(new Error(originalMessage), {
    meta: { driverAdapterError: { cause: { originalCode, originalMessage } } },
  });
}

describe('violatedConstraint', () => {
  it.each([
    ['violates check constraint "ck_users_email_lowercase"', 'ck_users_email_lowercase'],
    // A server set to another language quotes and words it differently.
    ['viola la restricción «check» «ck_users_email_lowercase»', 'ck_users_email_lowercase'],
    [
      'violates foreign key constraint "lost_reports_animal_id_fkey"',
      'lost_reports_animal_id_fkey',
    ],
    ['trg_matches_not_own: own sighting with own report', 'trg_matches_not_own'],
  ])('should name the constraint in "%s"', (message, name) => {
    expect(violatedConstraint(prismaError('23514', message))).toBe(name);
  });

  it.each([
    ['something else', new Error('connection refused')],
    ['a value that is not an error', 'ck_users_email_lowercase'],
    ['an error of another class', prismaError('42501', 'permission denied for ck_users_email')],
  ])('should find none in %s', (_case, error) => {
    expect(violatedConstraint(error)).toBeUndefined();
  });
});
