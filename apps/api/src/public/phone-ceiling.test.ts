// The ceiling of the phone numbers given in a day, however many ask. It counts every
// request, so it has a database of its own.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createReportsApp, newPerson } from '../common/testing/reports-app.js';
import type { ReportsApp } from '../common/testing/reports-app.js';
import { publishedReport } from '../common/testing/reports-fixtures.js';
import { createIsolatedDatabase } from '../crypto/testing/isolated-database.js';
import type { IsolatedDatabase } from '../crypto/testing/isolated-database.js';

let database: IsolatedDatabase;
let harness: ReportsApp;
let code: string;

beforeAll(async () => {
  database = await createIsolatedDatabase('phone_ceiling');
  harness = await createReportsApp({
    env: { DATABASE_URL: database.url, PHONE_DAILY_REQUESTS: '5' },
  });
  const owner = await newPerson(harness);
  const report = await publishedReport(owner);
  await owner.client.reauthenticate(owner.session);
  await owner
    .as(owner.client.put(`/api/v1/lost-reports/${report.id}/owner-phone`))
    .send({ phone: '+34612555777' })
    .expect(204);
  code = report.code!;
});
afterAll(async () => {
  await harness.close();
  await database.drop();
});

/** Somebody from an address that has asked for nothing yet. */
const ask = async () => {
  const client = harness.client();
  const captcha = await client.solveCaptcha();
  return client.post(`/api/v1/public/lost-reports/${code}/phone`).send({ captcha });
};

const logged = (message: string) => harness.logs.filter((line) => line.includes(message));

describe('the daily ceiling of phone numbers', () => {
  it('should stop everybody once reached, and raise the alarm before and when it is', async () => {
    for (let index = 0; index < 3; index += 1) expect((await ask()).status).toBe(200);
    expect(logged('Daily phone request limit')).toEqual([]);

    expect((await ask()).status).toBe(200);
    expect(logged('Daily phone request limit nearly reached')).toHaveLength(1);

    expect((await ask()).status).toBe(200);
    const refused = await ask();
    expect(refused.status).toBe(404);

    expect(refused.body).toMatchObject({ error: { code: 'PHONE_NOT_AVAILABLE' } });
    const [alarm] = logged('Daily phone request limit reached');
    // At the level that gets somebody's attention.
    expect(JSON.parse(alarm!)).toMatchObject({ level: 50 });
  });
});
