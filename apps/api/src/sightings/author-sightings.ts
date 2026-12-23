// Reads sightings for their authors: the only place where a contact goes back to
// whoever wrote it.
import type { AuthorSighting } from '@huellas/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { CONTACT_CRYPTO } from '../common/ports/contact-crypto.port.js';
import type { ContactCrypto } from '../common/ports/contact-crypto.port.js';
import { PrismaService } from '../database/prisma.service.js';
import { openContact } from './sighting-contact.js';
import { SightingPhotos } from './sighting-photos.js';
import { AUTHOR_SIGHTING, authorView } from './sighting-views.js';
import type { SightingWithAll } from './sighting-views.js';

@Injectable()
export class AuthorSightings {
  constructor(
    private readonly prisma: PrismaService,
    private readonly photos: SightingPhotos,
    @Inject(CONTACT_CRYPTO) private readonly crypto: ContactCrypto,
  ) {}

  /** Call it only after checking that the request comes from the author. */
  async get(sightingId: string): Promise<AuthorSighting> {
    const sighting = await this.prisma.sighting.findUnique({
      where: { id: sightingId },
      include: AUTHOR_SIGHTING,
    });
    if (!sighting) throw new AppError('NOT_FOUND', 404);
    return this.view(sighting);
  }

  async list(userId: string): Promise<AuthorSighting[]> {
    const sightings = await this.prisma.sighting.findMany({
      // What somebody published for a shelter belongs to the shelter.
      where: { authorUserId: userId, shelterId: null, anonymizedAt: null },
      include: AUTHOR_SIGHTING,
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
    });
    return sightings.map((sighting) => this.view(sighting));
  }

  private view(sighting: SightingWithAll): AuthorSighting {
    const contact = sighting.contact && openContact(this.crypto, sighting.contact);
    return authorView(sighting, contact, this.photos);
  }
}
