import type { CurrentLocation } from '../../generated/prisma/client.js';
import type { Tx } from './tx.js';

export const REVEAL_PORT = Symbol('RevealPort');

export type RevealedContact = { scamWarningKey: string } & (
  | { kind: 'PERSON'; phone?: string; email?: string; currentLocation: CurrentLocation | null }
  | { kind: 'SHELTER'; name: string; publicPhone?: string; publicEmail: string }
);

/** The only way a contact is ever decrypted for somebody else. */
export interface RevealPort {
  reveal(tx: Tx, matchId: string, viewerUserId: string): Promise<RevealedContact>;
}
