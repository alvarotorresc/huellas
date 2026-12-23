import type { OwnerLostReport, SavedReportDto } from '@huellas/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { publishedReport } from '../common/testing/reports-fixtures.js';
import { createReportsApp, newPerson } from '../common/testing/reports-app.js';
import type { Person, ReportsApp } from '../common/testing/reports-app.js';

let harness: ReportsApp;
let owner: Person;

beforeAll(async () => {
  harness = await createReportsApp();
  owner = await newPerson(harness);
});
afterAll(() => harness.close());

// Somebody new each time: an account publishes three reports a day.
const report = async (name = 'Toby') =>
  publishedReport(await newPerson(harness), {}, { animal: { species: 'DOG', name } });
const save = (person: Person, code: string) =>
  person.as(person.client.put(`/api/v1/saved-reports/${code}`));
const forget = (person: Person, code: string) =>
  person.as(person.client.delete(`/api/v1/saved-reports/${code}`));
const list = async (person: Person, query = '') => {
  const response = await person.as(person.client.get(`/api/v1/saved-reports${query}`)).expect(200);
  return response.body as { data: SavedReportDto[]; meta: { nextCursor: string | null } };
};
const setReport = (made: OwnerLostReport, data: object) =>
  harness.prisma.lostReport.update({ where: { id: made.id }, data });

describe('saved reports', () => {
  it('should save once, list what was saved and remove it', async () => {
    const person = await newPerson(harness);
    const made = await report();

    await save(person, made.code!).expect(204);
    await save(person, made.code!.toLowerCase()).expect(204);

    const { data } = await list(person);
    expect(data).toEqual([
      expect.objectContaining({
        report: expect.objectContaining({ code: made.code, state: 'OPEN', name: 'Toby' }) as object,
      }),
    ]);
    await forget(person, made.code!).expect(204);
    await forget(person, made.code!).expect(204);
    expect((await list(person)).data).toEqual([]);
  });

  it('should only show each person their own', async () => {
    const person = await newPerson(harness);
    const made = await report();
    await save(person, made.code!).expect(204);

    expect((await list(await newPerson(harness))).data).toEqual([]);
    expect((await list(owner)).data).toEqual([]);
    await harness.client().get('/api/v1/saved-reports').expect(401);
  });

  it('should refuse what is not open to anybody', async () => {
    const person = await newPerson(harness);
    const closed = await report();
    await setReport(closed, { status: 'CLOSED', closedAt: new Date(), closeReason: 'FOUND' });

    await save(person, closed.code!).expect(404);
    await save(person, 'H-ZZZZZ').expect(404);
    await save(person, 'nonsense').expect(404);
    await forget(person, 'H-ZZZZZ').expect(404);
  });

  it('should take out of the open ones what closes, saying how it ended', async () => {
    const person = await newPerson(harness);
    const reports = [await report('Found'), await report('Gone'), await report('Old')];
    for (const made of reports) await save(person, made.code!).expect(204);

    await setReport(reports[0]!, { status: 'CLOSED', closedAt: new Date(), closeReason: 'FOUND' });
    await setReport(reports[1]!, { status: 'CLOSED', closedAt: new Date(), closeReason: 'OTHER' });
    await setReport(reports[2]!, { status: 'ARCHIVED', archivedAt: new Date() });

    const { data } = await list(person);
    expect(data.map((saved) => ({ ...saved, savedAt: undefined }))).toEqual([
      { report: { code: reports[2]!.code, name: 'Old' }, outcome: 'ARCHIVED' },
      { report: { code: reports[1]!.code, name: 'Gone' }, outcome: 'CLOSED' },
      { report: { code: reports[0]!.code, name: 'Found' }, outcome: 'FOUND' },
    ]);
  });

  it('should say nothing about a report that moderation withdrew', async () => {
    const person = await newPerson(harness);
    const made = await report();
    await save(person, made.code!).expect(204);

    await setReport(made, { status: 'WITHDRAWN', withdrawnAt: new Date() });

    expect((await list(person)).data).toEqual([]);
  });

  it('should answer in pages, the latest saved first', async () => {
    const person = await newPerson(harness);
    const codes: string[] = [];
    for (const name of ['One', 'Two', 'Three']) {
      const made = await report(name);
      codes.unshift(made.code!);
      await save(person, made.code!).expect(204);
    }

    const first = await list(person, '?limit=2');
    const second = await list(person, `?limit=2&cursor=${first.meta.nextCursor}`);

    expect([...first.data, ...second.data].map(({ report }) => report.code)).toEqual(codes);
    expect(second.meta.nextCursor).toBeNull();
    await person.as(person.client.get('/api/v1/saved-reports?cursor=nonsense')).expect(400);
  });
});
