import { AppError } from './app-error.js';
import type { Tx } from './ports/tx.js';

/**
 * Holds the account for the rest of the transaction, or refuses if it is gone.
 * Start with it any transaction that writes rows belonging to an account: a
 * deletion then waits for the write, or the write for the deletion, and nothing
 * is left behind in the name of an account that no longer exists.
 *
 * To write the row of the account itself, put `status: 'ACTIVE'` in the `where`
 * of the update instead: two transactions holding the row and then updating it
 * would block each other.
 */
export async function holdActiveAccount(tx: Tx, userId: string): Promise<void> {
  const held = await tx.$queryRaw<unknown[]>`
    SELECT 1 FROM users WHERE id = ${userId}::uuid AND status = 'ACTIVE' FOR SHARE`;
  if (held.length === 0) throw new AppError('UNAUTHORIZED', 401);
}
