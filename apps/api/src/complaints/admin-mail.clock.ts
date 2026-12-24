// What the administrator, who is one person, is told: a summary once a day, and a
// message at once only for what cannot wait. However much arrives, urgent messages
// are never closer than three hours, and each one covers everything new since the
// last, so a flood neither fills the inbox nor hides a real case.
import { randomUUID } from 'node:crypto';
import { DEFAULT_LOCALE } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { madridDay } from '../common/days.js';
import { ClockProvider } from '../common/ports/clock.port.js';
import type { Clock } from '../common/ports/clock.port.js';
import { SPEND } from '../common/ports/spend.port.js';
import type { Spend } from '../common/ports/spend.port.js';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';
import { PrismaService } from '../database/prisma.service.js';
import { MAILER } from '../mail/mailer.js';
import type { Mailer } from '../mail/mailer.js';
import { renderEmail } from '../mail/template.js';
import type { EmailParts } from '../mail/template.js';
import { REASONS } from '../mail/texts.es.js';
import { parseWebUrl } from '../notifications/notifications.config.js';
import { LIMITS } from '../rate-limit/index.js';
import { CaseQueue } from './queue.service.js';
import { ADMIN_MAIL_TEXTS } from './texts.es.js';

export const URGENT_GAP_MS = 3 * 60 * 60 * 1000;
const DIGEST_HOUR = 8;
/** Requests for the phone of one report in a day that deserve a look. */
export const MANY_PHONE_REQUESTS = 100;
const DAY_MS = 24 * 60 * 60 * 1000;
const STATE = 'admin.mail';

const stateSchema = z.object({
  digestDay: z.string().optional(),
  urgentAt: z.iso.datetime().optional(),
  diskFullTold: z.boolean().optional(),
});
type State = z.infer<typeof stateSchema>;

const hourOfDay = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Madrid',
  hour: '2-digit',
  hourCycle: 'h23',
});

@ClockProvider()
@Injectable()
export class AdminMailClock implements Clock {
  private readonly webUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: CaseQueue,
    @Inject(MAILER) private readonly mailer: Mailer,
    @Inject(SPEND) private readonly spend: Spend,
    @Inject(ENV) env: Env,
  ) {
    this.webUrl = parseWebUrl(process.env, env.NODE_ENV);
  }

  async run(now: Date): Promise<void> {
    const admin = await this.prisma.user.findFirst({
      where: { isAdmin: true, status: 'ACTIVE' },
      select: { email: true },
    });
    if (!admin?.email) return;

    const stored = await this.prisma.systemFlag.findUnique({ where: { key: STATE } });
    const state = stateSchema.safeParse(stored?.value).data ?? {};
    await this.digest(admin.email, await this.urgent(admin.email, state, now), now);
  }

  private async urgent(to: string, state: State, now: Date): Promise<State> {
    const last = state.urgentAt ? new Date(state.urgentAt) : undefined;
    if (last && now.getTime() - last.getTime() < URGENT_GAP_MS) return state;

    const { disk } = await this.spend.gauges(now);
    const diskFull = disk.level >= 3;
    const fresh = await this.grave(last ?? new Date(now.getTime() - DAY_MS));
    const count = fresh + (diskFull && !state.diskFullTold ? 1 : 0);
    const next: State = { ...state, diskFullTold: diskFull };
    if (count === 0) {
      if (state.diskFullTold !== diskFull) await this.save(next);
      return next;
    }
    const { fact, tag, ...urgent } = ADMIN_MAIL_TEXTS.urgent;
    await this.send(to, {
      ...urgent,
      paragraphs: [...urgent.paragraphs],
      tag,
      facts: [[fact, '{count}']],
      values: { count },
    });
    next.urgentAt = now.toISOString();
    await this.save(next);
    return next;
  }

  /**
   * What puts somebody's contact or safety at stake: a confirmation taken back, a
   * contact nobody could be asked about, or a scam reported on something whose
   * contacts have been read.
   */
  private async grave(since: Date): Promise<number> {
    const undone = await this.prisma.contactRequest.count({
      where: {
        status: 'DECLINED',
        answeredAt: { gt: since },
        match: { decisions: { some: { toStatus: 'ACCEPTED' } } },
      },
    });
    const review = await this.prisma.contactRequest.count({
      where: {
        status: 'REVIEW',
        createdAt: { gt: since },
        match: { lostReport: { status: 'OPEN' } },
      },
    });
    const scams = await this.prisma.complaint.findMany({
      where: {
        status: 'PENDING',
        reason: { in: ['SCAM', 'ANIMAL_FOR_SALE'] },
        createdAt: { gt: since },
        OR: [{ lostReport: { reveals: { some: {} } } }, { sighting: { reveals: { some: {} } } }],
      },
      distinct: ['lostReportId', 'sightingId'],
      select: { id: true },
    });
    return undone + review + scams.length;
  }

  private async digest(to: string, state: State, now: Date): Promise<void> {
    const day = madridDay(now);
    if (state.digestDay === day || Number(hourOfDay.format(now)) < DIGEST_HOUR) return;

    const counts = await this.queue.counts(this.prisma);
    const [{ reports: phones }] = await this.prisma.$queryRaw<[{ reports: number }]>`
      SELECT count(*)::int AS reports FROM (
        SELECT object_id FROM rate_limit_hits
        WHERE bucket = ${LIMITS.phoneDistinctReports.bucket}
          AND created_at > ${new Date(now.getTime() - DAY_MS)}::timestamptz
        GROUP BY object_id HAVING count(*) >= ${MANY_PHONE_REQUESTS}
      ) busy`;
    const { mail, disk } = await this.spend.gauges(now);
    if (counts.length > 0 || phones > 0 || mail.level > 0 || disk.level > 0) {
      const { facts, paragraphs, ...digest } = ADMIN_MAIL_TEXTS.digest;
      const cases = counts.map(({ kind, cases: n }): [string, string] => [
        ADMIN_MAIL_TEXTS.kinds[kind],
        String(n),
      ]);
      await this.send(to, {
        ...digest,
        paragraphs: [...paragraphs],
        facts: [
          ...(cases.length > 0
            ? cases
            : [[facts.queue, ADMIN_MAIL_TEXTS.none] as [string, string]]),
          [facts.phones, '{phones}'],
          [facts.mail, '{mail} %'],
          [facts.disk, '{disk} %'],
        ],
        values: { phones, mail: mail.percent, disk: disk.percent },
      });
    }
    await this.save({ ...state, digestDay: day });
  }

  private async send(
    to: string,
    parts: Omit<EmailParts, 'button' | 'reason' | 'role'>,
  ): Promise<void> {
    const content = renderEmail(
      {
        ...parts,
        button: { label: ADMIN_MAIL_TEXTS.button, url: `${this.webUrl}/${DEFAULT_LOCALE}/admin` },
        reason: REASONS.admin,
        role: 'admin',
      },
      this.webUrl,
    );
    await this.mailer.send({ id: randomUUID(), to: [to], ...content });
  }

  private async save(value: State): Promise<void> {
    await this.prisma.systemFlag.upsert({
      where: { key: STATE },
      create: { key: STATE, value },
      update: { value },
    });
  }
}
