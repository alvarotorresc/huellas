// Sign-ups given up: a code or a link asked for by an address that never got an
// account. Those finished are counted by the database as the account is made. These
// are counted afterwards, never while the code is being asked for, which must not
// even read the accounts, and only once nothing sent can finish them. No address is
// copied anywhere.
import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { AUTH_CONFIG } from '../auth/index.js';
import type { AuthConfig } from '../auth/index.js';
import { ClockProvider } from '../common/ports/clock.port.js';
import type { Clock } from '../common/ports/clock.port.js';
import { PrismaService } from '../database/prisma.service.js';

const STATE = 'metrics.signups';
const DAY_MS = 24 * 60 * 60 * 1000;
/** Requests are deleted after a day: they are counted before that. */
const LATEST_MS = DAY_MS - 60 * 60 * 1000;

const stateSchema = z.object({ until: z.iso.datetime() });

@ClockProvider()
@Injectable()
export class SignupStartsClock implements Clock {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(AUTH_CONFIG) private readonly auth: AuthConfig,
  ) {}

  async run(now: Date): Promise<void> {
    const usable = Math.max(this.auth.linkSeconds, this.auth.codeSeconds) * 1000;
    const until = new Date(now.getTime() - Math.min(usable, LATEST_MS));
    await this.prisma.$transaction(async (tx) => {
      const stored = await tx.systemFlag.findUnique({ where: { key: STATE } });
      const last = stateSchema.safeParse(stored?.value).data?.until;
      const since = last ? new Date(last) : new Date(until.getTime() - DAY_MS);
      if (until <= since) return;

      // One for each address and day, however often it asks.
      await tx.$executeRaw`
        INSERT INTO product_events (name, created_at)
        SELECT 'signup_started', min(c.created_at)
        FROM auth_challenges c
        WHERE c.kind IN ('LOGIN_CODE', 'LOGIN_LINK')
          AND c.created_at > ${since}::timestamptz AND c.created_at <= ${until}::timestamptz
          AND NOT EXISTS (SELECT 1 FROM users u WHERE u.email = c.email)
          AND NOT EXISTS (
            SELECT 1 FROM auth_challenges p
            WHERE p.email = c.email AND p.kind IN ('LOGIN_CODE', 'LOGIN_LINK')
              AND p.created_at <= ${since}::timestamptz
              AND p.created_at > c.created_at - interval '1 day')
        GROUP BY c.email`;
      const value = { until: until.toISOString() };
      await tx.systemFlag.upsert({
        where: { key: STATE },
        create: { key: STATE, value },
        update: { value },
      });
    });
  }
}
