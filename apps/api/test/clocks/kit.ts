// Moving the clock of the application, never the dates in the database, and what
// the tests of its deadlines repeat.
import { SIGHTING_TOKEN_HEADER } from '@huellas/shared';
import { vi } from 'vitest';
import { dataOf } from '../journeys/world.js';
import type { Mail, Person, World } from '../journeys/world.js';
import type { Seen } from '../privacy/journey-kit.js';

export const DAY_MS = 24 * 60 * 60 * 1000;
export const HOUR_MS = 60 * 60 * 1000;

/** From here on the application believes it is `at`. */
export function setClock(at: Date | string | number): void {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(at) });
}

/** Moves the clock of the application forward. */
export const wait = (ms: number) => setClock(Date.now() + ms);
export const days = (count: number) => wait(count * DAY_MS);

/** The clocks run and whatever is due leaves, as the two timers of the API would. */
export async function round(world: World): Promise<Mail[]> {
  await world.runClocks(new Date());
  return world.deliver(new Date());
}

/** The token of the last link with that prefix found in some emails. */
export const tokenIn = (mails: { text: string }[], prefix: 'r' | 's' | 'c') =>
  mails
    .map((mail) => new RegExp(`/e#(${prefix}\\.[\\w.-]+)`).exec(mail.text)?.[1])
    .filter(Boolean)
    .at(-1)!;

export const asSighter = <T extends { set(name: string, value: string): T }>(
  test: T,
  token: string,
): T => test.set(SIGHTING_TOKEN_HEADER, token);

/** Whoever saw the animal says which report it is. */
export async function linkReport(seen: Seen, code: string): Promise<void> {
  await asSighter(seen.person.post(`/sightings/${seen.id}/links`), seen.token)
    .send({ reportCodes: [code] })
    .expect(200);
}

export interface ReportView {
  status: string;
  action: 'RENEW' | 'REOPEN' | null;
}

export const linkView = async (person: Person, token: string) =>
  dataOf<ReportView>(await person.post('/report-links/view').send({ token }).expect(200));

export const keep = (person: Person, token: string) =>
  person.post('/report-links/keep').send({ token });

export const reportRow = (world: World, id: string) =>
  world.prisma.lostReport.findUniqueOrThrow({ where: { id }, include: { animal: true } });

export const sightingRow = (world: World, id: string) =>
  world.prisma.sighting.findUniqueOrThrow({ where: { id } });
