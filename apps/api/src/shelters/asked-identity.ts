// The fields that say who a shelter is, and who asked for each of those waiting.
// What somebody asked for does not stay waiting once they are no longer a member.
import type { ShelterKind } from '@huellas/shared';
import type { Tx } from '../common/ports/tx.js';

export interface Identity {
  name: string;
  kind: ShelterKind;
  publicEmail: string;
  publicPhone: string | null;
}

export const FIELDS = ['name', 'kind', 'publicEmail', 'publicPhone'] as const;

export type AskedBy = Partial<Record<keyof Identity, string>>;

export const identityOf = ({ name, kind, publicEmail, publicPhone }: Identity): Identity => ({
  name,
  kind,
  publicEmail,
  publicPhone,
});

/**
 * Puts what a removed member asked for back to what is published. A change left
 * with nothing to ask is turned down. The caller holds the shelter for update.
 */
export async function dropAskedBy(tx: Tx, shelterId: string, userId: string): Promise<void> {
  const change = await tx.shelterChange.findFirst({ where: { shelterId, status: 'REQUESTED' } });
  if (!change) return;
  const askedBy = change.askedBy as AskedBy;
  const theirs = FIELDS.filter((field) => askedBy[field] === userId);
  if (theirs.length === 0) return;

  const published = identityOf(await tx.shelter.findUniqueOrThrow({ where: { id: shelterId } }));
  const left = {
    ...identityOf(change),
    ...Object.fromEntries(theirs.map((field) => [field, published[field]])),
  };
  const others = Object.entries(askedBy).filter(([, asker]) => asker !== userId);
  const asksNothing = FIELDS.every((field) => left[field] === published[field]);
  await tx.shelterChange.update({
    where: { id: change.id },
    // Kept as a record of what was asked, and never to be approved.
    data: asksNothing
      ? {
          status: 'REJECTED',
          rejectionReason: 'MEMBER_REMOVED',
          resolvedAt: new Date(),
          askedBy: {},
        }
      : { ...left, askedBy: Object.fromEntries(others) },
  });
}
