// The ceiling of the phone numbers given in a day, however many ask. It counts
// everybody, so it has a database of its own.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createReportsApp, newPerson } from '../common/testing/reports-app.js';
import type { ReportsApp } from '../common/testing/reports-app.js';
import { publishedReport } from '../common/testing/reports-fixtures.js';
import { createIsolatedDatabase } from '../crypto/testing/isolated-database.js';
import type { IsolatedDatabase } from '../crypto/testing/isolated-database.js';

let database: IsolatedDatabase;
let harness: ReportsApp;
let code: string;
let other: string;

beforeAll(async () => {
  database = await createIsolatedDatabase('phone_ceiling');
  harness = await createReportsApp({
    env: { DATABASE_URL: database.url, PHONE_DAILY_REQUESTS: '5' },
  });
  const withPhone = async () => {
    const owner = await newPerson(harness);
    const report = await publishedReport(owner);
    await owner.client.reauthenticate(owner.session);
    await owner
      .as(owner.client.put(`/api/v1/lost-reports/${report.id}/owner-phone`))
      .send({ phone: '+34612555777' })
      .expect(204);
    return report.code!;
  };
  code = await withPhone();
  other = await withPhone();
});
afterAll(async () => {
  await harness.close();
  await database.drop();
});

const ask = async (client: ReturnType<ReportsApp['client']>, of: string) => {
  const captcha = await client.solveCaptcha();
  return client.post(`/api/v1/public/lost-reports/${of}/phone`).send({ captcha });
};

/** Somebody from an address that has asked for nothing yet. */
const newcomer = () => harness.client();

const logged = (message: string) => harness.logs.filter((line) => line.includes(message));

describe('the daily ceiling of phone numbers', () => {
  it('should stop whoever collects them, and raise the alarm before and when it is reached', async () => {
    const collector = newcomer();
    for (let index = 0; index < 3; index += 1) {
      expect((await ask(newcomer(), code)).status).toBe(200);
    }
    expect((await ask(collector, code)).status).toBe(200);
    expect(logged('Daily phone request limit nearly reached')).toHaveLength(1);

    expect((await ask(newcomer(), code)).status).toBe(200);
    const refused = await ask(collector, other);

    expect(refused.status).toBe(404);
    expect(refused.body).toMatchObject({ error: { code: 'PHONE_NOT_AVAILABLE' } });
    const [alarm] = logged('Daily phone request limit reached');
    // At the level that gets somebody's attention.
    expect(JSON.parse(alarm!)).toMatchObject({ level: 50 });
  });

  it('should still give a neighbour the one they came for', async () => {
    const neighbour = newcomer();

    expect((await ask(neighbour, other)).status).toBe(200);
    // Asking again for the same one costs nothing, and a second one waits.
    expect((await ask(neighbour, other)).status).toBe(200);
    expect((await ask(neighbour, code)).status).toBe(404);
  });
});
