import type { Prisma } from '../../generated/prisma/client.js';

/** A transaction, or the client itself: ports join the caller's unit of work. */
export type Tx = Prisma.TransactionClient;
