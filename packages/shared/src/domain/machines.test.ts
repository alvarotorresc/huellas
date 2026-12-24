import { describe, expect, it } from 'vitest';
import {
  ALERT_ZONE_STATUSES,
  ANIMAL_STATUSES,
  COMPLAINT_STATUSES,
  MATCH_STATUSES,
  MEMBER_STATUSES,
  REPORT_STATUSES,
  SHELTER_STATUSES,
  SIGHTING_STATUSES,
  TRANSFER_STATUSES,
  VERIFICATION_STATUSES,
} from './enums.js';
import { canTransition, machines } from './machines.js';
import type { Actor, Transition } from './machines.js';

const ACTORS: Actor[] = ['OWNER', 'SIGHTER', 'MEMBER', 'ADMIN', 'SYSTEM', 'ADOPTER', 'USER'];

const NONE = '-';

// Each line reads "from > to: who can do it". The machines are written in terms
// of groups of states, so here every allowed change is spelled out on its own.
const EXPECTED: Record<keyof typeof machines, [readonly string[], string]> = {
  report: [
    REPORT_STATUSES,
    `
    - > DRAFT: OWNER
    DRAFT > -: OWNER
    DRAFT > OPEN: OWNER
    OPEN > CLOSED: OWNER SYSTEM
    OPEN > ARCHIVED: SYSTEM
    ARCHIVED > OPEN: OWNER
    OPEN > WITHDRAWN: ADMIN
    WITHDRAWN > OPEN: ADMIN
    `,
  ],
  sighting: [
    SIGHTING_STATUSES,
    `
    - > ACTIVE: SIGHTER MEMBER
    ACTIVE > CONFIRMED: OWNER
    CONFIRMED > ACTIVE: OWNER
    ACTIVE > ARCHIVED: SYSTEM
    CONFIRMED > ARCHIVED: SYSTEM
    ARCHIVED > ACTIVE: SYSTEM
    ARCHIVED > CONFIRMED: SYSTEM
    ACTIVE > CLOSED: SIGHTER MEMBER SYSTEM ADMIN
    CONFIRMED > CLOSED: SIGHTER MEMBER SYSTEM ADMIN
    ACTIVE > WITHDRAWN: ADMIN
    CONFIRMED > WITHDRAWN: ADMIN
    WITHDRAWN > ACTIVE: ADMIN
    WITHDRAWN > CONFIRMED: ADMIN
    `,
  ],
  match: [
    MATCH_STATUSES,
    `
    - > PENDING: SYSTEM SIGHTER OWNER
    - > BLOCKED: OWNER
    PENDING > REJECTED: OWNER
    PENDING > UNSURE: OWNER
    REJECTED > PENDING: OWNER
    REJECTED > UNSURE: OWNER
    UNSURE > PENDING: OWNER
    UNSURE > REJECTED: OWNER
    PENDING > ACCEPTED: OWNER
    REJECTED > ACCEPTED: OWNER
    UNSURE > ACCEPTED: OWNER
    ACCEPTED > PENDING: OWNER
    ACCEPTED > REJECTED: OWNER
    ACCEPTED > UNSURE: OWNER
    PENDING > BLOCKED: SYSTEM
    REJECTED > BLOCKED: SYSTEM
    UNSURE > BLOCKED: SYSTEM
    BLOCKED > PENDING: SYSTEM
    BLOCKED > REJECTED: SYSTEM
    BLOCKED > UNSURE: SYSTEM
    PENDING > CLOSED: SYSTEM
    REJECTED > CLOSED: SYSTEM
    UNSURE > CLOSED: SYSTEM
    ACCEPTED > CLOSED: SYSTEM
    BLOCKED > CLOSED: SYSTEM
    `,
  ],
  animal: [
    ANIMAL_STATUSES,
    `
    - > AT_HOME: OWNER
    AT_HOME > -: OWNER
    UNRESOLVED > -: OWNER
    AT_HOME > LOST: OWNER
    UNRESOLVED > LOST: OWNER
    ADOPTED > LOST: OWNER
    LOST > AT_HOME: OWNER SYSTEM
    LOST > UNRESOLVED: OWNER SYSTEM
    UNRESOLVED > AT_HOME: OWNER
    - > AT_SHELTER: SYSTEM MEMBER
    - > ADOPTION_AVAILABLE: SYSTEM MEMBER
    AT_SHELTER > AT_HOME: MEMBER
    AT_SHELTER > ADOPTION_AVAILABLE: MEMBER
    AT_SHELTER > RECLAIMED: SYSTEM
    ADOPTION_AVAILABLE > AT_HOME: MEMBER
    ADOPTION_RESERVED > AT_HOME: MEMBER
    ADOPTION_AVAILABLE > RECLAIMED: SYSTEM
    ADOPTION_RESERVED > RECLAIMED: SYSTEM
    RECLAIMED > AT_SHELTER: SYSTEM
    RECLAIMED > ADOPTION_AVAILABLE: SYSTEM
    RECLAIMED > ADOPTION_RESERVED: SYSTEM
    ADOPTION_AVAILABLE > ADOPTION_RESERVED: MEMBER
    ADOPTION_RESERVED > ADOPTION_AVAILABLE: MEMBER
    ADOPTION_RESERVED > ADOPTED: MEMBER
    ADOPTED > AT_HOME: ADOPTER
    `,
  ],
  transfer: [
    TRANSFER_STATUSES,
    `
    - > REQUESTED: SIGHTER MEMBER
    - > ACCEPTED: MEMBER
    REQUESTED > ACCEPTED: MEMBER ADOPTER
    REQUESTED > REJECTED: MEMBER ADOPTER
    REQUESTED > EXPIRED: SYSTEM
    `,
  ],
  verification: [
    VERIFICATION_STATUSES,
    `
    - > REQUESTED: USER
    REQUESTED > APPROVED: ADMIN
    REQUESTED > REJECTED: ADMIN
    APPROVED > REVOKED: ADMIN
    REJECTED > REQUESTED: USER
    `,
  ],
  member: [
    MEMBER_STATUSES,
    `
    - > INVITED: MEMBER ADMIN
    INVITED > ACTIVE: USER
    ACTIVE > REMOVED: MEMBER
    `,
  ],
  shelter: [
    SHELTER_STATUSES,
    `
    ACTIVE > FROZEN: SYSTEM
    FROZEN > ACTIVE: ADMIN
    `,
  ],
  zone: [
    ALERT_ZONE_STATUSES,
    `
    - > ACTIVE: OWNER
    ACTIVE > MUTED: OWNER
    MUTED > ACTIVE: OWNER
    ACTIVE > -: OWNER SYSTEM
    MUTED > -: OWNER SYSTEM
    `,
  ],
  complaint: [
    COMPLAINT_STATUSES,
    `
    - > PENDING: USER SYSTEM
    PENDING > IN_REVIEW: ADMIN
    IN_REVIEW > RESOLVED_REMOVED: ADMIN
    IN_REVIEW > RESOLVED_DISMISSED: ADMIN
    `,
  ],
};

const lines = (table: string) =>
  table
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .sort();

describe.each(Object.keys(EXPECTED) as (keyof typeof machines)[])('%s machine', (name) => {
  const [states, table] = EXPECTED[name];
  const machine = machines[name] as Transition<string>[];
  const withNone = [null, ...states];

  it('should allow exactly the listed changes, to exactly the listed actors', () => {
    const allowed = withNone.flatMap((from) =>
      withNone.flatMap((to) => {
        const actors = ACTORS.filter((actor) => canTransition(machine, from, to, actor));
        return actors.length ? [`${from ?? NONE} > ${to ?? NONE}: ${actors.sort().join(' ')}`] : [];
      }),
    );
    const expected = lines(table).map((line) => {
      const [change, actors = ''] = line.split(': ');
      return `${change}: ${actors.split(' ').sort().join(' ')}`;
    });

    expect(allowed.sort()).toEqual(expected.sort());
  });

  it('should name every change and list it only once', () => {
    const changes = machine.map(({ from, to }) => `${from} ${to}`);
    expect(new Set(changes).size).toBe(changes.length);
    expect(machine.every(({ event }) => event.length > 0)).toBe(true);
  });
});
