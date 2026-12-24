import type { Shelter, ShelterNeed, UpdateShelter } from '@levy/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { GEO_QUERIES } from '../common/ports/geo-queries.port.js';
import type { GeoQueries } from '../common/ports/geo-queries.port.js';
import type { Tx } from '../common/ports/tx.js';
import { PrismaService } from '../database/prisma.service.js';
import { IdentityChanges } from './identity-changes.service.js';
import { mailboxesOf } from './mailboxes.js';
import { SHELTER_PROFILE, ShelterAccess } from './shelter-access.js';
import { toShelter } from './views.js';

@Injectable()
export class ProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ShelterAccess,
    private readonly identity: IdentityChanges,
    @Inject(GEO_QUERIES) private readonly geo: GeoQueries,
  ) {}

  /** A revoked shelter still reads its own profile, and changes nothing in it. */
  async get(userId: string, shelterId: string): Promise<Shelter> {
    await this.access.member(this.prisma, userId, shelterId);
    const shelter = await this.prisma.shelter.findUniqueOrThrow({
      where: { id: shelterId },
      include: SHELTER_PROFILE,
    });
    return toShelter(shelter, await this.identity.pending(this.prisma, shelterId));
  }

  /** Takes back a new name, kind or contact that nobody has looked at yet. */
  async withdrawChange(userId: string, shelterId: string): Promise<Shelter> {
    await this.prisma.$transaction(async (tx) => {
      await this.lockForChange(tx, userId, shelterId);
      await this.identity.withdraw(tx, shelterId);
    });
    return this.get(userId, shelterId);
  }

  /**
   * The name, the kind and the public contact wait for the administrator; the
   * rest changes at once, and so does taking the phone away, which names nobody.
   */
  async update(userId: string, shelterId: string, changes: UpdateShelter): Promise<Shelter> {
    const { location, name, kind, publicEmail, publicPhone, needs, ...profile } = changes;
    if (location && !(await this.geo.countryAt(this.prisma, location))) {
      throw new AppError('OUTSIDE_ACTIVE_COUNTRY', 400);
    }
    await this.prisma.$transaction(async (tx) => {
      const current = await this.lockForChange(tx, userId, shelterId);
      if (profile.interestEmails) {
        await this.assertMailboxes(tx, shelterId, profile.interestEmails);
      }
      const asked = { name, kind, publicEmail, publicPhone: publicPhone ?? undefined };
      await this.identity.propose(tx, userId, current, asked);
      if (publicPhone === null) await this.identity.forgetPhone(tx, shelterId);
      if (needs) await this.replaceNeeds(tx, shelterId, needs);
      await tx.shelter.update({
        where: { id: shelterId },
        data: {
          ...profile,
          ...(publicPhone === null && { publicPhone }),
          ...(location && { lat: location.lat, lng: location.lng }),
        },
      });
    });
    return this.get(userId, shelterId);
  }

  /**
   * In place, so that a new line under a title does not count as erased. A title that goes
   * does, and with it whatever came after: an erasure is noted by its place, and an
   * older backup has it where it was.
   */
  private async replaceNeeds(tx: Tx, shelterId: string, needs: ShelterNeed[]): Promise<void> {
    const before = await tx.shelterNeed.findMany({
      where: { shelterId },
      orderBy: { position: 'asc' },
    });
    const gone = before.find(({ title }) => !needs.some((need) => need.title === title));
    const kept = Math.min(needs.length, gone ? gone.position - 1 : needs.length);
    await tx.shelterNeed.deleteMany({ where: { shelterId, position: { gt: kept } } });
    for (const [index, need] of needs.entries()) {
      const position = index + 1;
      await tx.shelterNeed.upsert({
        where: { shelterId_position: { shelterId, position } },
        create: { shelterId, position, ...need },
        update: need,
      });
    }
  }

  private async lockForChange(tx: Tx, userId: string, shelterId: string) {
    await this.access.lock(tx, userId, shelterId, 'UPDATE');
    return this.access.operatingMember(tx, userId, shelterId);
  }

  /** Mail about people only goes where a member can be told apart from a stranger. */
  private async assertMailboxes(tx: Tx, shelterId: string, emails: string[]): Promise<void> {
    const { allowed } = (await mailboxesOf(tx, shelterId))!;
    const strangers = emails.flatMap((email, index) =>
      allowed.has(email) ? [] : [{ field: `interestEmails.${index}`, code: 'not_a_member' }],
    );
    if (strangers.length > 0) throw new AppError('VALIDATION_ERROR', 400, strangers);
  }
}
