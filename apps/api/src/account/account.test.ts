import { randomUUID } from 'node:crypto';
import { Injectable, Module } from '@nestjs/common';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHarness, uniqueEmail } from '../auth/testing/app.js';
import type { Harness, Session } from '../auth/testing/app.js';
import type { AppError } from '../common/app-error.js';
import { holdActiveAccount } from '../common/held-account.js';
import { ErasureStepProvider } from '../common/ports/erasure-step.port.js';
import type { ErasureStep } from '../common/ports/erasure-step.port.js';
import type { Tx } from '../common/ports/tx.js';

const ran: string[] = [];
let failing = false;
/** Set by a test to stop a deletion half way. */
let pause: ((tx: Tx) => Promise<void>) | undefined;

@ErasureStepProvider()
@Injectable()
class PausingStep implements ErasureStep {
  readonly order = 110;

  async erase(tx: Tx): Promise<void> {
    const waiting = pause;
    pause = undefined;
    await waiting?.(tx);
  }
}

/** Stands for the step of another module, to see when and how it runs. */
function step(order: number, name: string) {
  @ErasureStepProvider()
  @Injectable()
  class Step implements ErasureStep {
    readonly order = order;

    async erase(tx: Tx, userId: string): Promise<void> {
      const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
      ran.push(`${name}:${user.email ? 'with-email' : 'blank'}`);
      await tx.productEvent.create({ data: { name: `${name}:${userId}` } });
      if (failing) throw new Error('a module failed');
    }
  }
  return Step;
}

@Module({ providers: [step(50, 'later'), step(20, 'earlier'), PausingStep] })
class OtherModules {}

const bearer = { type: 'bearer' } as const;

describe('deleting the account', { timeout: 30_000 }, () => {
  let harness: Harness;

  beforeAll(async () => {
    harness = await createHarness({ modules: [OtherModules] });
  });
  afterAll(async () => {
    await harness.close();
  });
  beforeEach(() => {
    ran.length = 0;
    failing = false;
  });

  const signedIn = async (email?: string) => {
    const client = harness.client();
    const session = await client.signIn(email);
    await client.reauthenticate(session);
    return session;
  };
  const remove = (session: Session, payload?: object) => {
    const call = harness.client().delete('/api/v1/me').auth(session.token, bearer);
    return payload ? call.send(payload) : call;
  };
  const preview = (session: Session) =>
    harness.client().get('/api/v1/me/deletion-preview').auth(session.token, bearer);
  const userOf = (session: Session) =>
    harness.prisma.user.findUniqueOrThrow({ where: { id: session.userId } });
  const shelterOf = async (...members: Session[]) => {
    const shelter = await harness.prisma.shelter.create({
      data: {
        name: `Refuge ${randomUUID()}`,
        kind: 'RESCUE',
        address: 'Invented street 1',
        lat: 37.38,
        lng: -5.99,
        publicEmail: 'refuge@example.test',
      },
    });
    for (const { userId } of members) {
      await harness.prisma.shelterMember.create({
        data: { shelterId: shelter.id, userId, status: 'ACTIVE', joinedAt: new Date() },
      });
    }
    return shelter;
  };

  it('should preview what the account holds', async () => {
    const session = await harness.client().signIn();
    await harness.prisma.animal.create({
      data: { species: 'DOG', owners: { create: { userId: session.userId } } },
    });
    await harness.prisma.alertZone.create({
      data: {
        userId: session.userId,
        slot: 1,
        name: 'Home',
        lat: 37.38,
        lng: -5.99,
        radiusMeters: 500,
      },
    });
    const colleague = await harness.client().signIn();
    await shelterOf(session, colleague);
    const alone = await shelterOf(session);

    const response = await preview(session).expect(200);

    expect(response.body).toEqual({
      data: {
        reports: 0,
        sightings: 0,
        animals: 1,
        zones: 1,
        sheltersLosingLastMember: [{ id: alone.id, name: alone.name }],
      },
    });
  });

  it('should ask to prove the email first', async () => {
    const session = await harness.client().signIn();

    const response = await remove(session).expect(401);

    expect(response.body).toMatchObject({ error: { code: 'REAUTH_REQUIRED' } });
    expect((await userOf(session)).status).toBe('ACTIVE');
    await harness.client().delete('/api/v1/me').expect(401);
  });

  it('should run every step in order and leave no way back in', async () => {
    const other = await harness.client().signIn();
    const session = await signedIn(other.email);
    await harness.prisma.user.update({
      where: { id: session.userId },
      data: { googleSubject: `google-${session.userId}` },
    });
    await harness.client().requestCode(session.email).expect(202);

    const response = await remove(session).expect(204);

    expect(ran).toEqual(['earlier:with-email', 'later:with-email']);
    expect(String(response.headers['set-cookie'])).toContain('__Host-session=;');
    expect(await userOf(session)).toMatchObject({
      status: 'DELETED',
      email: null,
      emailVerifiedAt: null,
      googleSubject: null,
      isAdmin: false,
    });
    expect(await harness.prisma.deviceSession.count({ where: { userId: session.userId } })).toBe(0);
    expect(
      await harness.prisma.authChallenge.count({
        where: { OR: [{ userId: session.userId }, { email: session.email }] },
      }),
    ).toBe(0);
    for (const { token } of [session, other]) {
      await harness.client().get('/api/v1/me').auth(token, bearer).expect(401);
    }

    // The same address is free again, for a new account with nothing of the old one.
    const again = await harness.client().signIn(session.email);
    expect(again.userId).not.toBe(session.userId);
  });

  it('should delete an account that has no address', async () => {
    const session = await signedIn();
    await harness.prisma.user.update({ where: { id: session.userId }, data: { email: null } });

    await remove(session).expect(204);

    expect((await userOf(session)).status).toBe('DELETED');
  });

  it('should delete everything or nothing', async () => {
    const session = await signedIn();
    failing = true;

    await remove(session).expect(500);

    expect((await userOf(session)).email).toBe(session.email);
    expect(
      await harness.prisma.productEvent.count({ where: { name: { contains: session.userId } } }),
    ).toBe(0);
    await harness.client().get('/api/v1/me').auth(session.token, bearer).expect(200);
  });

  it('should delete once when asked twice at once', async () => {
    const session = await signedIn();

    const responses = await Promise.all([remove(session), remove(session)]);

    expect(responses.map(({ status }) => status).sort()).toEqual([204, 401]);
    expect(ran).toHaveLength(2);
  });

  it('should warn before freezing a shelter and go on only if confirmed', async () => {
    const session = await signedIn();
    const shelter = await shelterOf(session);

    const response = await remove(session, { confirmFreeze: false }).expect(409);

    expect(response.body).toMatchObject({
      error: { code: 'LAST_SHELTER_MEMBER', details: [{ id: shelter.id, name: shelter.name }] },
    });
    expect(ran).toEqual([]);
    await remove(session, { confirmFreeze: true }).expect(204);
  });

  describe('writing while the account is being deleted', () => {
    /** Starts both and lets the deletion finish only once the write is waiting for it. */
    const during = async (session: Session, write: () => Promise<number>) => {
      let finish = () => {};
      const paused = new Promise<number>((reached) => {
        pause = async (tx) => {
          const [row] = await tx.$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`;
          reached(row!.pid);
          await new Promise<void>((resolve) => (finish = resolve));
        };
      });
      const removal = remove(session).then((response) => response.status);
      const deletion = await paused;
      const written = write();
      await vi.waitFor(
        async () => {
          const waiting = await harness.prisma.$queryRaw<unknown[]>`
            SELECT 1 FROM pg_stat_activity WHERE ${deletion}::int = ANY(pg_blocking_pids(pid))`;
          expect(waiting.length).toBeGreaterThan(0);
        },
        { timeout: 15_000 },
      );
      finish();
      return [await removal, await written];
    };

    it('should refuse to change the profile', async () => {
      const session = await signedIn();

      const statuses = await during(session, () =>
        harness
          .client()
          .patch('/api/v1/me')
          .auth(session.token, bearer)
          .send({ emailOptIn: false })
          .then((response) => response.status),
      );

      expect(statuses).toEqual([204, 401]);
      expect((await userOf(session)).emailOptIn).toBe(true);
    });

    it('should refuse what a module writes holding the account', async () => {
      const session = await signedIn();

      const statuses = await during(session, () =>
        harness.prisma
          .$transaction(async (tx) => {
            await holdActiveAccount(tx, session.userId);
            await tx.animalOwner.create({
              data: {
                user: { connect: { id: session.userId } },
                animal: { create: { species: 'CAT', name: 'Survivor' } },
              },
            });
            return 201;
          })
          .catch((error: AppError) => error.status),
      );

      expect(statuses).toEqual([204, 401]);
      expect(await harness.prisma.animalOwner.count({ where: { userId: session.userId } })).toBe(0);
    });
  });

  it('should refuse fields it does not know', async () => {
    const session = await signedIn(uniqueEmail());

    await remove(session, { userId: randomUUID() }).expect(400);

    expect((await userOf(session)).status).toBe('ACTIVE');
  });
});
