import { Inject, Injectable, Optional } from '@nestjs/common';
import { NOTIFICATIONS } from '@huellas/shared';
import { CONTACT_CRYPTO } from '../common/ports/contact-crypto.port.js';
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import type { Tx } from '../common/ports/tx.js';
import type {
  EntityType,
  NotificationChannel,
  NotificationKey,
} from '../generated/prisma/client.js';
import { PUSH_SENDER } from '../common/ports/push-sender.port.js';
import type { PushSender } from '../common/ports/push-sender.port.js';

/** Who a message is for. The same shape as the columns of its row. */
export interface Target {
  recipientUserId: string | null;
  recipientShelterId: string | null;
  recipientSightingId: string | null;
  entityType: EntityType | null;
  entityId: string | null;
}

/** Finds the addresses of a recipient. They are never stored or logged. */
@Injectable()
export class Recipients {
  constructor(
    @Inject(CONTACT_CRYPTO) private readonly crypto: ContactCrypto,
    @Optional() @Inject(PUSH_SENDER) private readonly push?: PushSender,
  ) {}

  /** Channels a new message goes through, given what the recipient has and wants. */
  async channelsFor(
    tx: Tx,
    key: NotificationKey,
    target: Target,
    sealedEmail: string | undefined,
  ): Promise<NotificationChannel[]> {
    const { channels, optOut } = NOTIFICATIONS[key];
    const user = target.recipientUserId
      ? await tx.user.findUnique({ where: { id: target.recipientUserId } })
      : null;

    if (user && optOut === 'MY_REPORTS') {
      const wanted =
        key === 'LINKED_SIGHTING_UPDATED' ? user.reportUpdatesEnabled : user.reportRemindersEnabled;
      if (!wanted) return [];
    }
    if (user && optOut === 'DIGEST' && !user.quietDigestEnabled) return [];
    if (target.recipientShelterId && optOut === 'SHELTER_MATCHES') {
      const shelter = await tx.shelter.findUnique({ where: { id: target.recipientShelterId } });
      if (!shelter?.matchEmailsEnabled) return [];
    }

    const push = channels !== 'EMAIL' && (await this.pushUserFor(tx, target)) !== null;
    // "No email" silences only what can be turned off: never the critical or the
    // transactional ones.
    const email =
      channels !== 'PUSH' &&
      !(user && optOut !== null && !user.emailOptIn) &&
      (sealedEmail !== undefined || (await this.hasEmail(tx, target)));

    switch (channels) {
      case 'PUSH_AND_EMAIL':
        return [...(push ? ['PUSH' as const] : []), ...(email ? ['EMAIL' as const] : [])];
      default:
        if (push) return ['PUSH'];
        return email ? ['EMAIL'] : [];
    }
  }

  /** The account to push to, when it has a live subscription. */
  async pushUserFor(tx: Tx, target: Target): Promise<string | null> {
    if (!this.push) return null;
    let userId = target.recipientUserId;
    if (target.recipientSightingId) {
      const sighting = await tx.sighting.findUnique({
        where: { id: target.recipientSightingId },
        select: { authorUserId: true },
      });
      userId = sighting?.authorUserId ?? null;
    }
    if (!userId) return null;
    const subscriptions = await tx.deviceSession.count({
      where: {
        userId,
        status: 'ACTIVE',
        revokedAt: null,
        expiresAt: { gt: new Date() },
        pushChannel: { not: 'NONE' },
      },
    });
    return subscriptions > 0 ? userId : null;
  }

  // Queuing only needs to know that there is an address: a contact is decrypted
  // when the message is sent, and not inside the request that causes it.
  private async hasEmail(tx: Tx, target: Target): Promise<boolean> {
    const sightingId = target.recipientSightingId;
    if (!sightingId) return (await this.emailsFor(tx, target)).length > 0;
    const contacts = await tx.sightingContact.count({
      where: { sightingId, emailCiphertext: { not: null } },
    });
    return contacts > 0;
  }

  async emailsFor(tx: Tx, target: Target): Promise<string[]> {
    if (target.recipientUserId) {
      const user = await tx.user.findUnique({ where: { id: target.recipientUserId } });
      return user?.status === 'ACTIVE' && user.email ? [user.email] : [];
    }
    if (target.recipientShelterId) {
      const shelter = await tx.shelter.findUnique({ where: { id: target.recipientShelterId } });
      if (!shelter) return [];
      return shelter.interestEmails.length > 0 ? shelter.interestEmails : [shelter.publicEmail];
    }
    if (target.recipientSightingId) {
      return this.sighterEmails(tx, target.recipientSightingId);
    }
    if (!target.entityId) return [];
    if (target.entityType === 'AUTH_CHALLENGE') {
      // A spent or expired challenge has nothing left to say.
      const challenge = await tx.authChallenge.findFirst({
        where: { id: target.entityId, consumedAt: null, expiresAt: { gt: new Date() } },
      });
      return challenge ? [challenge.newEmail ?? challenge.email] : [];
    }
    if (target.entityType === 'MEMBERSHIP') {
      const member = await tx.shelterMember.findFirst({
        where: { id: target.entityId, status: 'INVITED' },
      });
      return member?.invitedEmail ? [member.invitedEmail] : [];
    }
    return [];
  }

  // Writing to whoever reported is not a disclosure: nobody sees the address, so
  // there is no reveal to record.
  private async sighterEmails(tx: Tx, sightingId: string): Promise<string[]> {
    const contact = await tx.sightingContact.findUnique({ where: { sightingId } });
    if (!contact?.emailCiphertext) return [];
    const aad = `sighting_contacts:${sightingId}:email_ciphertext`;
    return [this.crypto.decrypt(contact.emailCiphertext, contact.keyVersion, aad)];
  }
}
