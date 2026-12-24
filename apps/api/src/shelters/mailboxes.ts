// Where the mail of a shelter goes: its public contact, which is what was
// verified, and the addresses its members sign in with. Any other address would
// keep receiving what people send long after whoever wrote it in had left.
import type { Tx } from '../common/ports/tx.js';

interface Mailboxes {
  publicEmail: string;
  interestEmails: string[];
  /** Every address the shelter may have its mail sent to. */
  allowed: Set<string>;
}

export async function mailboxesOf(tx: Tx, shelterId: string): Promise<Mailboxes | null> {
  const shelter = await tx.shelter.findUnique({
    where: { id: shelterId },
    select: {
      publicEmail: true,
      interestEmails: true,
      members: { where: { status: 'ACTIVE' }, select: { user: { select: { email: true } } } },
    },
  });
  if (!shelter) return null;
  const { publicEmail, interestEmails, members } = shelter;
  const allowed = new Set([publicEmail, ...members.flatMap(({ user }) => user?.email ?? [])]);
  return { publicEmail, interestEmails, allowed };
}

/** The addresses a message of the shelter is sent to now. */
export async function inboxesOf(tx: Tx, shelterId: string): Promise<string[]> {
  const mailboxes = await mailboxesOf(tx, shelterId);
  if (!mailboxes) return [];
  const { publicEmail, interestEmails, allowed } = mailboxes;
  const chosen = interestEmails.filter((email) => allowed.has(email));
  return chosen.length > 0 ? chosen : [publicEmail];
}

/**
 * Cuts off whoever stops being a member: the invitations they sent, the changes
 * of the shelter they asked for, the adoption codes, which they may have kept,
 * and their address. The caller
 * holds the shelter and has already removed them.
 */
export async function cutOff(tx: Tx, shelterId: string, userId: string): Promise<void> {
  await tx.shelterMember.deleteMany({
    where: { shelterId, invitedByUserId: userId, status: 'INVITED' },
  });
  // Kept as a record of what they asked, and never to be approved.
  await tx.shelterChange.updateMany({
    where: { shelterId, requestedByUserId: userId, status: 'REQUESTED' },
    data: { status: 'REJECTED', rejectionReason: 'MEMBER_REMOVED', resolvedAt: new Date() },
  });
  await tx.transfer.deleteMany({
    where: { kind: 'ANIMAL', status: 'REQUESTED', fromShelterId: shelterId, fromUserId: userId },
  });
  await dropStrangers(tx, shelterId);
}

export async function dropStrangers(tx: Tx, shelterId: string): Promise<void> {
  const mailboxes = await mailboxesOf(tx, shelterId);
  if (!mailboxes) return;
  const { interestEmails, allowed } = mailboxes;
  const kept = interestEmails.filter((email) => allowed.has(email));
  if (kept.length === interestEmails.length) return;
  await tx.shelter.update({ where: { id: shelterId }, data: { interestEmails: kept } });
}
