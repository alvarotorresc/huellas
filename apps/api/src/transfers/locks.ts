// The order every transfer takes its rows in: the accounts it will write to, the
// shelter, the sighting and last the transfer. Deleting an account takes the same.
import type { Tx } from '../common/ports/tx.js';

export async function lockSighting(tx: Tx, sightingId: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM sightings WHERE id = ${sightingId}::uuid FOR UPDATE`;
}

export async function lockTransfer(tx: Tx, transferId: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM transfers WHERE id = ${transferId}::uuid FOR UPDATE`;
}

/**
 * Whoever brought the animal and whoever claimed it get a message, so neither
 * account may be deleted halfway through.
 */
export async function holdRecipients(tx: Tx, sightingId: string): Promise<void> {
  await tx.$queryRaw`
    SELECT 1 FROM users WHERE id IN (
      SELECT author_user_id FROM sightings WHERE id = ${sightingId}::uuid
      UNION
      SELECT r.owner_user_id FROM matches m JOIN lost_reports r ON r.id = m.lost_report_id
      WHERE m.sighting_id = ${sightingId}::uuid AND m.status = 'ACCEPTED'
    ) ORDER BY id FOR SHARE`;
}
