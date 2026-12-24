// The ladder of what is given up as the two things that can run out fill up: the
// daily ration of email and the disk of the photos. From 60 % the administrator is
// told and photos get smaller and fewer; from 80 % old ones are purged sooner and
// messages that can wait do; from 90 % new accounts stop and only what somebody
// is waiting for is sent. Nothing about an owner's animal is ever held back.
import { SPEND_STEPS_PERCENT } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { Gauge, Spend } from '../common/ports/spend.port.js';
import { madridDay } from '../common/days.js';
import { PrismaService } from '../database/prisma.service.js';
import type { NotificationKey } from '../generated/prisma/client.js';
import { DISK_PROBE, SIGNUPS_PAUSE_AT } from './spend.config.js';
import type { DiskProbe } from './spend.config.js';

export const MAIL_DAILY_CAP = Symbol('MailDailyCap');

/** Summaries and reminders, the first to wait. */
const DEFERRABLE: readonly NotificationKey[] = [
  'ZONE_QUIET_DIGEST',
  'ZONE_NEW_REPORT',
  'ZONE_NEW_SIGHTING',
  'REPORT_REMINDER',
  'REPORT_ARCHIVED',
  'LINKED_SIGHTING_UPDATED',
];

/**
 * What still leaves at the last step: codes and links to get in, and everything
 * between somebody who saw an animal and whoever is looking for it.
 */
const ESSENTIAL: readonly NotificationKey[] = [
  'LOGIN_CODE',
  'LOGIN_LINK',
  'ACCOUNT_DELETED_SUMMARY',
  'SIGHTING_MAGIC_LINK',
  'SIGHTING_LINKED',
  'STRONG_MATCH',
  'SIGHTING_CONFIRMED',
  'SIGHTING_CONFIRMATION_REVERTED',
  'CONTACT_PERMISSION_REQUESTED',
  'CONTACT_PERMISSION_GRANTED',
  'SHELTER_CLAIM_REQUESTED',
  'SHELTER_CLAIM_ANSWERED',
  'ADOPTION_TRANSFER_CODE',
];

/** How often what was held is looked at again. */
const HOLD_MS = 60 * 60 * 1000;
/** The count of the day is not worth reading for every message. */
const CACHE_MS = 30_000;

const gauge = (used: number, capacity: number): Gauge => {
  const percent = capacity > 0 ? Math.floor((used / capacity) * 100) : 0;
  const level = SPEND_STEPS_PERCENT.filter((step) => percent >= step).length;
  return { used, capacity, percent, level };
};

@Injectable()
export class SpendService implements Spend {
  private mailCache: { at: number; day: string; sent: number } | undefined;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(MAIL_DAILY_CAP) private readonly mailCap: number,
    @Inject(DISK_PROBE) private readonly disk: DiskProbe,
    @Inject(SIGNUPS_PAUSE_AT) private readonly pauseAt: number | null,
  ) {}

  async gauges(now: Date): Promise<{ mail: Gauge; disk: Gauge }> {
    const { used, capacity } = await this.disk();
    return {
      mail: gauge(await this.countSent(now), this.mailCap),
      disk: gauge(used, capacity),
    };
  }

  async diskLevel(): Promise<number> {
    const { used, capacity } = await this.disk();
    return gauge(used, capacity).level;
  }

  async stopsSignups(): Promise<boolean> {
    if (this.pauseAt === null) return false;
    const { used, capacity } = await this.disk();
    return gauge(used, capacity).percent >= this.pauseAt;
  }

  async holdMail(key: NotificationKey, now: Date): Promise<Date | null> {
    const { level } = gauge(await this.sentToday(now), this.mailCap);
    const held =
      !ESSENTIAL.includes(key) && (level >= 3 || (level === 2 && DEFERRABLE.includes(key)));
    if (held) return new Date(now.getTime() + HOLD_MS);
    // What is let through counts at once: a thousand can fall due in one round,
    // long before the next time the sent ones are counted.
    this.mailCache!.sent += 1;
    return null;
  }

  /** Asked for every message that may wait, so it is counted now and then. */
  private async sentToday(now: Date): Promise<number> {
    const day = madridDay(now);
    const cached = this.mailCache;
    if (cached && cached.day === day && Math.abs(now.getTime() - cached.at) < CACHE_MS) {
      return cached.sent;
    }
    const sent = await this.countSent(now);
    this.mailCache = { at: now.getTime(), day, sent };
    return sent;
  }

  private async countSent(now: Date): Promise<number> {
    const day = madridDay(now);
    const [{ sent }] = await this.prisma.$queryRaw<[{ sent: number }]>`
      SELECT count(*)::int AS sent FROM notifications
      WHERE channel = 'EMAIL'
        AND sent_at >= (${day}::date::timestamp AT TIME ZONE 'Europe/Madrid')
        AND sent_at <= ${now}::timestamptz`;
    return sent;
  }
}
