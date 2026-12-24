// Decides when what fell in somebody's zones reaches them: the first at once, what
// comes within a quarter of an hour together, a few a day at most, and nothing
// during their quiet hours. What is held back goes out later in one summary.
//
// Anybody nearby can use up the day of somebody else, so the few a day are counted
// for lost animals apart from sightings, which need no account, and the reports
// of one account take no more than one of them. Even then others could fill them,
// so past the few a day a lost animal still leaves: together with any other, in
// one message an hour at most.
import { dedupeKey, NOTIFICATION_TIMING } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import type { Tx } from '../common/ports/tx.js';
import { PUBLIC_SIGHTING } from '../common/views/public-sighting.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma, User } from '../generated/prisma/client.js';
import { QUOTAS } from '../rate-limit/index.js';
import { reportState, sightingState } from '../notifications/current-state.js';
import {
  nextTime,
  quietUntil,
  quietWindowOf,
  timeZoneOf,
  wallClock,
  type QuietWindow,
} from '../notifications/quiet-hours.js';

/** People decided for at the same time, which leaves connections for the requests. */
const AT_ONCE = 3;
const WINDOW_MS = NOTIFICATION_TIMING.groupingWindowMinutes * 60_000;
/** Between messages about lost animals, once those of the day are used up. */
const PAST_THE_DAY_MS = QUOTAS.lostMessagesPastTheDayEveryMinutes * 60_000;
/** Longer than a day, whatever the clocks do. */
const LOOKBACK_MS = 26 * 60 * 60_000;
/** When the summary of a day that ran over goes out to whoever sets no quiet hours. */
const SUMMARY_MINUTE = 9 * 60;

const PENDING = {
  zone: true,
  lostReport: true,
  sighting: { include: PUBLIC_SIGHTING },
} as const satisfies Prisma.ZoneAlertInclude;

type Pending = Prisma.ZoneAlertGetPayload<{ include: typeof PENDING }>;

const stateOf = (alert: Pending) =>
  alert.lostReport ? reportState(alert.lostReport) : sightingState(alert.sighting!);

/** Still asked for: the zone is there, is not muted and wants this kind of news. */
function wanted({ zone, lostReportId }: Pending): boolean {
  if (zone?.status !== 'ACTIVE') return false;
  return lostReportId ? zone.notifyReports : zone.notifySightings;
}

/** The counts and zones that a message about several says. */
function about(alerts: Pending[]) {
  const lost = alerts.filter((alert) => alert.lostReportId !== null).length;
  return {
    lost: String(lost),
    seen: String(alerts.length - lost),
    zoneIds: [...new Set(alerts.map((alert) => alert.zoneId!))].join(','),
  };
}

interface SentAlert {
  messageKey: string | null;
  lostReport: { ownerUserId: string | null } | null;
}

/**
 * What is left for the summary, of what has just come up: sightings once the
 * messages of the day are used up, and a second report of one account.
 */
function overTheDay(news: Pending[], sent: SentAlert[], cap: number): Pending[] {
  const messages = new Set(sent.map((alert) => alert.messageKey!));
  const heard = new Set(sent.map((alert) => alert.lostReport?.ownerUserId).filter(Boolean));
  return news.filter((alert) =>
    alert.lostReport ? heard.has(alert.lostReport.ownerUserId) : messages.size >= cap,
  );
}

/** Whether as many messages about lost animals as the day holds have left. */
function reportsFull(sent: SentAlert[], cap: number): boolean {
  const messages = new Set(sent.map((alert) => alert.messageKey!));
  return [...messages].filter((key) => key.startsWith('ZONE_NEW_REPORT:')).length >= cap;
}

@Injectable()
export class ZoneDelivery {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
    private readonly logger: PinoLogger,
  ) {}

  /** Everybody with something due at `now`. Several processes can run it at once. */
  async run(now = new Date()): Promise<void> {
    const due = await this.prisma.$queryRaw<{ userId: string }[]>`
      SELECT DISTINCT user_id AS "userId" FROM zone_alerts
      WHERE handled_at IS NULL AND (due_at IS NULL OR due_at <= ${now.toISOString()}::timestamptz)`;

    const waiting = due.values();
    const work = async () => {
      // Each takes the next person from the same list until there is none.
      for (const { userId } of waiting) {
        try {
          await this.prisma.$transaction((tx) => this.deliver(tx, userId, now));
        } catch (error) {
          this.logger.error({ err: error, userId }, 'Zone alerts left for the next round');
        }
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, work));
  }

  private async deliver(tx: Tx, userId: string, now: Date): Promise<void> {
    // Another process is already deciding for this person.
    const [lock] = await tx.$queryRaw<[{ free: boolean }]>`
      SELECT pg_try_advisory_xact_lock(hashtextextended(${`zone-alerts:${userId}`}, 0)) AS free`;
    if (!lock.free) return;
    // An account being deleted is waited for, and then gets nothing.
    const [active] = await tx.$queryRaw<unknown[]>`
      SELECT 1 FROM users WHERE id = ${userId}::uuid AND status = 'ACTIVE' FOR SHARE`;
    if (!active) return;
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });

    const pending = await tx.zoneAlert.findMany({
      where: { userId, handledAt: null, OR: [{ dueAt: null }, { dueAt: { lte: now } }] },
      include: PENDING,
      // The closest first, and among equals the latest.
      orderBy: [{ distanceMeters: 'asc' }, { createdAt: 'desc' }],
    });
    const alerts = pending.filter((alert) => wanted(alert) && stateOf(alert) !== 'UNAVAILABLE');
    await this.drop(tx, pending, alerts, now);
    if (alerts.length === 0) return;

    const zone = await timeZoneOf(tx, userId);
    const window = quietWindowOf(user);
    const quiet = window && quietUntil(window, zone, now);
    if (quiet) return this.holdForSummary(tx, alerts, quiet);
    if (alerts.some((alert) => alert.forDigest)) return this.summarise(tx, user, alerts, now);
    await this.alert(tx, user, alerts, { now, zone, window });
  }

  private async alert(
    tx: Tx,
    user: User,
    alerts: Pending[],
    { now, zone, window }: { now: Date; zone: string; window: QuietWindow | null },
  ): Promise<void> {
    // What has closed since is no news any more.
    const news = alerts.filter((alert) => stateOf(alert) === 'CURRENT');
    await this.drop(tx, alerts, news, now);
    if (news.length === 0) return;

    const sent = await tx.zoneAlert.findMany({
      where: {
        userId: user.id,
        forDigest: false,
        messageKey: { not: null },
        handledAt: { gt: new Date(now.getTime() - LOOKBACK_MS) },
      },
      select: {
        messageKey: true,
        handledAt: true,
        lostReport: { select: { ownerUserId: true } },
      },
    });
    const today = wallClock(now, zone).day;
    const ofToday = sent.filter((alert) => wallClock(alert.handledAt!, zone).day === today);
    const overflow = overTheDay(news, ofToday, user.zoneAlertDailyCap);
    if (overflow.length > 0) {
      await this.holdForSummary(tx, overflow, this.nextSummary(now, zone, window));
    }
    const fitting = news.filter((alert) => !overflow.includes(alert));
    if (fitting.length === 0) return;

    const last = Math.max(0, ...sent.map((alert) => alert.handledAt!.getTime()));
    // With the day full only lost animals are left in `fitting`.
    const apart = reportsFull(ofToday, user.zoneAlertDailyCap) ? PAST_THE_DAY_MS : WINDOW_MS;
    if (now.getTime() - last < apart) {
      await this.update(tx, fitting, { dueAt: new Date(last + apart) });
      return;
    }
    await this.send(tx, user.id, fitting, now);
  }

  private nextSummary(now: Date, zone: string, window: QuietWindow | null): Date {
    if (window) return nextTime(window.end, zone, now);
    return nextTime(SUMMARY_MINUTE, zone, nextTime(0, zone, now));
  }

  /** One message: about the only one, or about all of them together. */
  private async send(tx: Tx, userId: string, alerts: Pending[], now: Date): Promise<void> {
    const main = alerts.find((alert) => alert.lostReportId !== null) ?? alerts[0]!;
    const key = main.lostReportId ? 'ZONE_NEW_REPORT' : 'ZONE_NEW_SIGHTING';
    const id = main.lostReportId ?? main.sightingId!;
    await this.notifications.notify(tx, {
      key,
      recipient: { userId },
      entity: { type: main.lostReportId ? 'LOST_REPORT' : 'SIGHTING', id },
      params: {
        zoneId: main.zoneId!,
        ...(main.sighting && { variant: main.sighting.inCustody ? 'inCustody' : 'seen' }),
        ...(alerts.length > 1 && { count: String(alerts.length), ...about(alerts) }),
      },
      notBefore: now,
    });
    await this.update(tx, alerts, {
      handledAt: now,
      messageKey: dedupeKey(key, { recipient: userId, entity: id }),
    });
  }

  private async summarise(tx: Tx, user: User, alerts: Pending[], now: Date): Promise<void> {
    if (!user.quietDigestEnabled) return this.drop(tx, alerts, [], now);
    const occurrence = now.toISOString();
    await this.notifications.notify(tx, {
      key: 'ZONE_QUIET_DIGEST',
      recipient: { userId: user.id },
      entity: { type: 'ZONE_DIGEST', id: user.id },
      occurrence,
      params: about(alerts),
      notBefore: now,
    });
    await this.update(tx, alerts, {
      handledAt: now,
      forDigest: true,
      messageKey: dedupeKey('ZONE_QUIET_DIGEST', {
        recipient: user.id,
        entity: user.id,
        occurrence,
      }),
    });
  }

  private async holdForSummary(tx: Tx, alerts: Pending[], until: Date): Promise<void> {
    await this.update(tx, alerts, { dueAt: until, forDigest: true });
  }

  /** Marks as done, with no message, those of `all` that are not in `kept`. */
  private async drop(tx: Tx, all: Pending[], kept: Pending[], now: Date): Promise<void> {
    const keep = new Set(kept);
    const gone = all.filter((alert) => !keep.has(alert));
    if (gone.length > 0) await this.update(tx, gone, { handledAt: now });
  }

  private async update(
    tx: Tx,
    alerts: Pending[],
    data: Prisma.ZoneAlertUpdateManyMutationInput,
  ): Promise<void> {
    await tx.zoneAlert.updateMany({ where: { id: { in: alerts.map((alert) => alert.id) } }, data });
  }
}
