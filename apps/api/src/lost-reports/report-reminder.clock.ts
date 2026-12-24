// "Are you still looking?", thirty and sixty days after the last news. A clock that
// was stopped past both asks once, the later question.
import { Inject, Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { eachDue } from '../clocks/each-due.js';
import { ClockProvider } from '../common/ports/clock.port.js';
import type { Clock } from '../common/ports/clock.port.js';
import { NOTIFICATION_PORT } from '../common/ports/notification.port.js';
import type { NotificationPort } from '../common/ports/notification.port.js';
import { PrismaService } from '../database/prisma.service.js';
import { anchorOf, dueReminders, lockReport } from './report-deadlines.js';

@ClockProvider()
@Injectable()
export class ReportReminderClock implements Clock {
  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: PinoLogger,
    @Inject(NOTIFICATION_PORT) private readonly notifications: NotificationPort,
  ) {}

  async run(now: Date): Promise<void> {
    const due = await dueReminders(this.prisma, now);
    await eachDue(this.prisma, this.logger, due, async (tx, id) => {
      await lockReport(tx, id);
      // Renewed, closed or reminded while this was waiting.
      const [still] = await dueReminders(tx, now, id);
      if (!still) return;
      const report = await tx.lostReport.update({
        where: { id },
        data: { reminderCount: still.reminder },
      });
      await this.notifications.notify(tx, {
        key: 'REPORT_REMINDER',
        recipient: { userId: report.ownerUserId! },
        entity: { type: 'LOST_REPORT', id },
        // Each time the owner renews, the two reminders start over.
        occurrence: `${anchorOf(report).getTime()}-${still.reminder}`,
        params: { variant: still.reminder === 1 ? 'first' : 'second' },
      });
    });
  }
}
