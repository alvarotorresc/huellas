// Once sign-ups are open again, whoever left an address is told and forgotten. A
// few a day, so that the list never eats the ration of email that codes need.
import { appConfig } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { ClockProvider } from '../common/ports/clock.port.js';
import type { Clock } from '../common/ports/clock.port.js';
import { CONTACT_CRYPTO } from '../common/ports/contact-crypto.port.js';
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import { SPEND } from '../common/ports/spend.port.js';
import type { Spend } from '../common/ports/spend.port.js';
import { madridDay } from '../common/days.js';
import { ENV } from '../config/env.js';
import type { Env } from '../config/env.js';
import { contactAad } from '../crypto/encrypted-columns.js';
import { PrismaService } from '../database/prisma.service.js';
import { MAILER } from '../mail/mailer.js';
import type { Mailer } from '../mail/mailer.js';
import { renderEmail } from '../mail/template.js';
import { parseWebUrl } from '../notifications/notifications.config.js';
import { SignupsService } from './signups.service.js';
import { WAITLIST_TEXTS } from './texts.es.js';

export const REOPENING_EMAILS_PER_DAY = 60;
const SENT = 'waitlist.sent';

@ClockProvider()
@Injectable()
export class SignupReopeningClock implements Clock {
  private readonly webUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly signups: SignupsService,
    private readonly logger: PinoLogger,
    @Inject(CONTACT_CRYPTO) private readonly crypto: ContactCrypto,
    @Inject(MAILER) private readonly mailer: Mailer,
    @Inject(SPEND) private readonly spend: Spend,
    @Inject(ENV) env: Env,
  ) {
    this.webUrl = parseWebUrl(process.env, env.NODE_ENV);
  }

  async run(now: Date): Promise<void> {
    await this.signups.followDisk((await this.spend.diskLevel()) >= 3);
    if (await this.signups.paused()) return;
    // With the ration of email running short, these can wait.
    if ((await this.spend.gauges(now)).mail.level >= 2) return;

    const day = madridDay(now);
    const stored = await this.prisma.systemFlag.findUnique({ where: { key: SENT } });
    const before = stored?.value as { day?: string; count?: number } | null;
    let count = before?.day === day ? (before.count ?? 0) : 0;

    const waiting = await this.prisma.signupWaitlistEntry.findMany({
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: Math.max(0, REOPENING_EMAILS_PER_DAY - count),
    });
    for (const entry of waiting) {
      const to = this.crypto.decrypt(
        entry.emailCiphertext,
        entry.keyVersion,
        contactAad('signup_waitlist_entries', entry.id, 'email_ciphertext'),
      );
      const content = renderEmail({
        title: WAITLIST_TEXTS.title,
        body: WAITLIST_TEXTS.body,
        values: { brand: appConfig.displayName },
        link: { url: this.webUrl, label: WAITLIST_TEXTS.openLink },
        footer: WAITLIST_TEXTS.footer,
      });
      try {
        await this.mailer.send({ id: entry.id, to: [to], ...content });
      } catch {
        // Tried again on the next round; the address is never written down.
        this.logger.warn({ entryId: entry.id }, 'Reopening email not sent');
        break;
      }
      await this.prisma.signupWaitlistEntry.delete({ where: { id: entry.id } });
      count += 1;
      const value = { day, count };
      await this.prisma.systemFlag.upsert({
        where: { key: SENT },
        create: { key: SENT, value },
        update: { value },
      });
    }
  }
}
