import { randomUUID } from 'node:crypto';
import { Controller, Delete, Get, Module } from '@nestjs/common';
import { Secret, TOTP } from 'otpauth';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AuditService } from '../audit/audit.service.js';
import { createHarness, uniqueEmail } from '../auth/testing/app.js';
import type { AccountHarness, Session } from '../auth/testing/app.js';

/** A route somebody adds later, without remembering to protect it. */
@Controller('v1')
class ForgottenController {
  @Get('admin/forgotten')
  read(): string {
    return 'secret';
  }

  @Delete('admin/forgotten')
  remove(): string {
    return 'gone';
  }
}

@Module({ controllers: [ForgottenController] })
class ForgottenModule {}

interface Body {
  data: { otpauthUri: string; recoveryCodes: string[] };
  meta: { nextCursor: string | null; hasMore: boolean };
  error: { code: string };
}
const body = (response: { body: unknown }) => response.body as Body;
const bearer = { type: 'bearer' } as const;
const HOUR = 60 * 60 * 1000;

describe('administration', { timeout: 30_000 }, () => {
  let harness: AccountHarness;
  let admin: Session;
  let totp: TOTP;
  let recovery: string[];

  beforeAll(async () => {
    harness = await createHarness({ modules: [ForgottenModule] });
    await harness.prisma.user.updateMany({ where: { isAdmin: true }, data: { isAdmin: false } });
    admin = await harness.client().signIn();
    await harness.prisma.user.update({ where: { id: admin.userId }, data: { isAdmin: true } });
  });
  afterAll(async () => {
    await harness.prisma.user.update({ where: { id: admin.userId }, data: { isAdmin: false } });
    await harness.close();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const call = (
    method: 'get' | 'post' | 'delete',
    path: string,
    session: Session | null = admin,
  ) => {
    const test = harness.client()[method](`/api/v1/admin/${path}`);
    return session ? test.auth(session.token, bearer) : test;
  };
  const verify = (code: string) => call('post', 'second-factor/verify').send({ code });
  // Each test uses a later time step, because a used code cannot be used again.
  let step = 0;
  const nextCode = () => {
    step += 2;
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + step * 30_000 });
    return totp.generate();
  };

  it('should not exist for visitors nor for other accounts', async () => {
    const user = await harness.client().signIn();
    for (const session of [null, user]) {
      for (const [method, path] of [
        ['get', 'forgotten'],
        ['delete', 'forgotten'],
        ['get', 'audit-log'],
        ['post', 'second-factor/enroll'],
        ['post', 'second-factor/verify'],
      ] as const) {
        const response = await call(method, path, session).expect(404);
        expect(body(response).error.code).toBe('NOT_FOUND');
      }
      // However the path is spelt.
      const test = harness.client().get('/API/V1/ADMIN/Forgotten/');
      await (session ? test.auth(session.token, bearer) : test).expect(404);
    }
  });

  it('should ask the administrator for a second factor', async () => {
    for (const path of ['forgotten', 'audit-log']) {
      const response = await call('get', path).expect(401);
      expect(body(response).error.code).toBe('SECOND_FACTOR_REQUIRED');
    }
    await verify('123456').expect(400);
  });

  it('should ask for the email again before a secret is handed out', async () => {
    // Somebody holding a stolen session would otherwise add an authenticator of theirs.
    const response = await call('post', 'second-factor/enroll').expect(401);

    expect(body(response).error.code).toBe('REAUTH_REQUIRED');
    expect(await harness.prisma.adminSecondFactor.count({ where: { userId: admin.userId } })).toBe(
      0,
    );
  });

  it('should enrol once the authenticator proves it works', async () => {
    // Also the first time: the code goes to the email the account signs in with.
    await harness.client().reauthenticate(admin);
    await call('post', 'second-factor/enroll').expect(200);
    // Starting again before confirming replaces the secret.
    const response = await call('post', 'second-factor/enroll').expect(200);
    const { otpauthUri, recoveryCodes } = body(response).data;
    const secret = new URL(otpauthUri).searchParams.get('secret')!;
    totp = new TOTP({ secret: Secret.fromBase32(secret) });
    recovery = recoveryCodes;

    expect(recovery).toHaveLength(10);
    expect(new Set(recovery).size).toBe(10);
    const stored = await harness.prisma.adminSecondFactor.findUniqueOrThrow({
      where: { userId: admin.userId },
    });
    expect(Buffer.from(stored.secretCiphertext).toString('latin1')).not.toContain(secret);
    expect(stored.recoveryCodeHashes.join()).not.toContain(recovery[0]);

    // Not on until confirmed: a recovery code does not open anything yet.
    await verify(recovery[0]!).expect(400);
    await call('post', 'second-factor/confirm').send({ code: '000000' }).expect(400);
    await call('post', 'second-factor/confirm').send({ code: totp.generate() }).expect(204);

    await call('get', 'forgotten').expect(200);
    for (const path of ['second-factor/enroll', 'second-factor/confirm']) {
      const again = await call('post', path).send(path.endsWith('confirm') ? { code: '1' } : {});
      expect([again.status, body(again).error.code]).toContain(
        path.endsWith('confirm') ? 'VALIDATION_ERROR' : 'ALREADY_ENROLLED',
      );
    }
    await call('post', 'second-factor/confirm').send({ code: '123456' }).expect(409);
  });

  it('should ask again after twelve hours and in every new session', async () => {
    const other = await harness.client().signIn(admin.email);
    await call('get', 'forgotten', other).expect(401);

    await verify(nextCode()).expect(204);
    vi.setSystemTime(Date.now() + 12 * HOUR - 60_000);
    await call('get', 'forgotten').expect(200);
    vi.setSystemTime(Date.now() + 2 * 60_000);
    await call('get', 'forgotten').expect(401);
  });

  it('should accept a code of the authenticator only once', async () => {
    const code = nextCode();

    const statuses = (await Promise.all([verify(code), verify(code)])).map(({ status }) => status);

    expect(statuses.sort()).toEqual([204, 400]);
    await verify(code).expect(400);
  });

  it('should accept each recovery code once', async () => {
    await verify(recovery[0]!.toUpperCase()).expect(204);
    await verify(recovery[0]!).expect(400);
    const statuses = (await Promise.all([verify(recovery[1]!), verify(recovery[1]!)])).map(
      ({ status }) => status,
    );
    expect(statuses.sort()).toEqual([204, 400]);
  });

  it('should stop guessing after five attempts', async () => {
    await harness.prisma.rateLimitHit.deleteMany({ where: { bucket: 'second-factor' } });
    for (let i = 0; i < 5; i++) await verify('not-a-code').expect(400);

    await verify(recovery[2]!).expect(429);
    await harness.prisma.rateLimitHit.deleteMany({ where: { bucket: 'second-factor' } });
    await verify(recovery[2]!).expect(204);
  });

  describe('the record of what administrators do', () => {
    const record = (audit: AuditService, targetType: string) =>
      harness.prisma.$transaction((tx) =>
        audit.record(tx, {
          adminUserId: admin.userId,
          action: 'TEST',
          targetType,
          targetId: randomUUID(),
          details: { count: 1 },
        }),
      );

    it('should be written with the change, or not at all', async () => {
      const audit = harness.app.get(AuditService);
      const type = randomUUID();

      await expect(
        harness.prisma.$transaction(async (tx) => {
          await audit.record(tx, { adminUserId: admin.userId, action: 'TEST', targetType: type });
          throw new Error('the change failed');
        }),
      ).rejects.toThrow();

      expect(await harness.prisma.adminAuditLog.count({ where: { targetType: type } })).toBe(0);
    });

    it('should be listed newest first, a page at a time', async () => {
      const audit = harness.app.get(AuditService);
      await verify(nextCode()).expect(204);
      await record(audit, 'first');
      await record(audit, 'second');

      const page = await call('get', 'audit-log?limit=1').expect(200);
      expect(page.body).toMatchObject({
        data: [{ targetType: 'second' }],
        meta: { hasMore: true },
      });
      const next = await call('get', `audit-log?limit=1&cursor=${body(page).meta.nextCursor}`);
      expect(next.body).toMatchObject({ data: [{ targetType: 'first' }] });
      await call('get', 'audit-log?limit=0').expect(400);
      const all = await call('get', 'audit-log?limit=100').expect(200);
      expect(body(all).meta).toEqual({ nextCursor: null, hasMore: false });
    });

    it.each([
      `UPDATE admin_audit_logs SET action = 'OTHER'`,
      'DELETE FROM admin_audit_logs',
      'TRUNCATE admin_audit_logs',
    ])('should not be changed by the application: %s', async (statement) => {
      await record(harness.app.get(AuditService), 'kept');
      const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
      await client.connect();
      try {
        await expect(client.query(statement)).rejects.toThrow();
      } finally {
        await client.end();
      }
    });
  });

  describe('an intruder who only reads the email of the administrator', () => {
    const intruder = () => harness.client().signIn(admin.email);
    const forget = () =>
      harness.prisma.rateLimitHit.deleteMany({
        where: { bucket: { in: ['second-factor', 'totp-failed', 'totp-locked'] } },
      });
    const wrongTotp = () => {
      const valid = [-30_000, 0, 30_000].map((shift) =>
        totp.generate({ timestamp: Date.now() + shift }),
      );
      return ['000000', '111111', '222222', '333333'].find((code) => !valid.includes(code))!;
    };
    const guess = async (session: Session, code: string) =>
      (await call('post', 'second-factor/verify', session).send({ code })).status;
    const alerts = () => harness.mails.filter((mail) => mail.to.includes(admin.email));
    const MINUTES = 60_000;

    it(
      'should get ten guesses at the authenticator, and then one a day',
      { timeout: 90_000 },
      async () => {
        await forget();
        vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });
        const thief = await intruder();
        const told = alerts().length;
        // As many an hour as one session may send.
        const spend = async (hours: number) => {
          let compared = 0;
          for (let hour = 0; hour < hours; hour++) {
            for (let i = 0; i < 5; i++) {
              if ((await guess(thief, wrongTotp())) === 400) compared++;
            }
            vi.setSystemTime(Date.now() + 60 * MINUTES);
          }
          return compared;
        };

        expect(await spend(23)).toBe(10);
        expect(alerts().length - told).toBe(1);
        expect(alerts().at(-1)!.text).not.toMatch(/\b\d{6}\b/);
        expect(await spend(24)).toBe(1);
      },
    );

    it('should not shut the administrator out of the recovery codes', async () => {
      await forget();
      const thief = await intruder();
      for (let i = 0; i < 5; i++) await guess(thief, 'not-a-code');
      expect(await guess(thief, 'not-a-code')).toBe(429);

      await verify(recovery[3]!).expect(204);
    });

    it('should record how many guesses there were when the administrator gets in', async () => {
      await forget();
      const thief = await intruder();
      for (let i = 0; i < 3; i++) await guess(thief, wrongTotp());

      await verify(nextCode()).expect(204);

      const row = await harness.prisma.adminAuditLog.findFirstOrThrow({
        where: { adminUserId: admin.userId, action: 'SECOND_FACTOR_PASSED' },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      });
      expect(row.details).toEqual({ method: 'TOTP', failedBefore: 3 });
    });

    it('should not move the account elsewhere nor delete it', async () => {
      const thief = await intruder();
      await harness.client().reauthenticate(thief);
      const as = (method: 'post' | 'delete', path: string) =>
        harness.client()[method](`/api/v1/${path}`).auth(thief.token, bearer);

      const responses = [
        await as('post', 'me/email').send({ newEmail: uniqueEmail() }),
        await as('post', 'me/email/confirm').send({ code: '000000' }),
        await as('delete', 'me'),
      ];

      for (const response of responses) {
        expect([response.status, body(response).error.code]).toEqual([
          401,
          'SECOND_FACTOR_REQUIRED',
        ]);
      }
    });

    it('should let the administrator change the address with the second factor', async () => {
      await verify(nextCode()).expect(204);
      await harness.client().reauthenticate(admin);

      await harness
        .client()
        .post('/api/v1/me/email')
        .auth(admin.token, bearer)
        .send({ newEmail: uniqueEmail() })
        .expect(202);
    });

    it('should hold every step of the second factor, with the change itself', async () => {
      const rows = await harness.prisma.adminAuditLog.findMany({
        where: { adminUserId: admin.userId, targetType: 'ADMIN_SECOND_FACTOR' },
      });

      expect(new Set(rows.map(({ action }) => action))).toEqual(
        new Set([
          'SECOND_FACTOR_ENROLLED',
          'SECOND_FACTOR_CONFIRMED',
          'SECOND_FACTOR_PASSED',
          'SECOND_FACTOR_LOCKED',
        ]),
      );
      expect(JSON.stringify(rows)).not.toContain(recovery[0]);
    });
  });
});
