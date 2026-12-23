// The shape every clock with deadlines shares: one transaction for each row that is
// due, which locks it and looks again, so that neither another process nor a
// request in between makes it happen twice.
import type { PinoLogger } from 'nestjs-pino';
import type { Tx } from '../common/ports/tx.js';
import type { PrismaService } from '../database/prisma.service.js';

/** A row of one of these can mean many matches to go through. */
const TIMEOUT_MS = 15_000;

/** One that fails is left for the next round and does not hold back the others. */
export async function eachDue(
  prisma: PrismaService,
  logger: PinoLogger,
  due: { id: string }[],
  work: (tx: Tx, id: string) => Promise<void>,
): Promise<void> {
  for (const { id } of due) {
    try {
      await prisma.$transaction((tx) => work(tx, id), { timeout: TIMEOUT_MS });
    } catch (error) {
      logger.error({ id, err: error }, 'Deadline left for the next round');
    }
  }
}
