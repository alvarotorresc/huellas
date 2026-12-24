// What the tests of the administration do again and again. Everything goes through
// the routes, as in the journeys.
import { randomUUID } from 'node:crypto';
import type { CaseDetail, CaseSummary, CreatedSighting } from '@huellas/shared';
import { dataOf, hoursAgo, picture } from '../journeys/world.js';
import type { Person, World } from '../journeys/world.js';
import { NEARBY } from '../shelters/kit.js';

export const seen = (finder: Person, changes: object = {}) => ({
  species: 'DOG',
  inCustody: false,
  location: { ...NEARBY, source: 'DEVICE' },
  areaLabel: 'La Cartuja',
  occurredAt: hoursAgo(2),
  colors: ['BROWN'],
  size: 'MEDIUM',
  contact: { email: finder.email },
  ...changes,
});

export async function publishSeen(finder: Person, changes: object = {}): Promise<CreatedSighting> {
  const response = await finder.report(seen(finder, changes), await picture());
  if (response.status !== 201) throw new Error(JSON.stringify(response.body));
  return dataOf<CreatedSighting>(response);
}

/** A report of something, with a captcha unless the person is signed in. */
export async function complain(
  person: Person,
  body: object,
  { captcha = true, key = randomUUID() }: { captcha?: boolean; key?: string } = {},
) {
  return person
    .post('/complaints')
    .set('Idempotency-Key', key)
    .send({
      reason: 'SCAM',
      ...(captcha && { captcha: await person.solvedCaptcha() }),
      ...body,
    });
}

export const cases = async (admin: Person, query = ''): Promise<CaseSummary[]> =>
  dataOf<CaseSummary[]>(await admin.get(`/admin/cases${query}`).expect(200));

export const caseOf = async (admin: Person, kind: string, id: string): Promise<CaseDetail> =>
  dataOf<CaseDetail>(await admin.get(`/admin/cases/${kind}/${id}`).expect(200));

export const resolve = (
  admin: Person,
  kind: string,
  id: string,
  action: string,
  note = 'Checked by hand',
  /** What was read, which turning down reports has to name. */
  version?: string,
) => admin.post(`/admin/cases/${kind}/${id}/resolve`).send({ action, note, version });

export const restore = (admin: Person, kind: string, id: string) =>
  admin.post(`/admin/cases/${kind}/${id}/restore`).send({ note: 'The claim was right' });

/** The actions of the record of the administration, oldest first. */
export async function recorded(world: World, targetId?: string): Promise<string[]> {
  const rows = await world.prisma.adminAuditLog.findMany({
    where: targetId ? { targetId } : {},
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  return rows.map(({ action }) => action);
}
