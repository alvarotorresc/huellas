import { randomUUID } from 'node:crypto';
import { Controller, Delete, Get, Module } from '@nestjs/common';
import { Secret, TOTP } from 'otpauth';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AuditService } from '../audit/audit.service.js';
import { createHarness } from '../auth/testing/app.js';
import type { Harness, Session } from '../auth/testing/app.js';
import { SecondFactorService } from './second-factor.service.js';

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
  let harness: Harness;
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

  it('should say it cannot enrol while nothing can encrypt the secret', async () => {
    const bare = new SecondFactorService(harness.prisma, undefined as never, undefined as never);

    await expect(bare.enroll({ userId: admin.userId } as never)).rejects.toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
    });
  });

  it('should enrol once the authenticator proves it works', async () => {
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
      await record(audit, 'first');
      await record(audit, 'second');
      await verify(nextCode()).expect(204);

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
});
