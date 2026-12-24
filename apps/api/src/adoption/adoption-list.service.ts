// The animals waiting for a home anywhere, the latest first. Only what a public
// shelter offers: nothing adopted, taken down or of a shelter out of public.
import type { AdoptionCard, AdoptionListQuery } from '@levy/shared';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../common/app-error.js';
import { Page } from '../common/page.js';
import { PHOTO_STORAGE } from '../common/ports/photo-storage.port.js';
import type { PhotoStorage } from '../common/ports/photo-storage.port.js';
import { codeOf, publicPhoto } from '../common/views/public-fields.js';
import { PrismaService } from '../database/prisma.service.js';

export const ADOPTION_PAGE_SIZE = 12;

const OFFERED = ['ADOPTION_AVAILABLE', 'ADOPTION_RESERVED'] as const;

interface Cursor {
  createdAt: Date;
  id: string;
}

const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;

const encodeCursor = ({ createdAt, id }: Cursor) =>
  Buffer.from(JSON.stringify([createdAt.toISOString(), id])).toString('base64url');

function decodeCursor(cursor: string): Cursor {
  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(cursor, 'base64url').toString());
  } catch {
    value = null;
  }
  const [moment, id] = Array.isArray(value) ? (value as unknown[]) : [];
  const createdAt = new Date(typeof moment === 'string' ? moment : NaN);
  // Also refuses the dates that the database cannot hold, thousands of years ago.
  if (!(createdAt.getTime() >= 0) || typeof id !== 'string' || !UUID.test(id)) {
    throw new AppError('VALIDATION_ERROR', 400, [{ field: 'cursor', code: 'invalid' }]);
  }
  return { createdAt, id };
}

@Injectable()
export class AdoptionListService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(PHOTO_STORAGE) private readonly storage: PhotoStorage,
  ) {}

  async list({ species, cursor }: AdoptionListQuery): Promise<Page<AdoptionCard>> {
    const after = cursor === undefined ? undefined : decodeCursor(cursor);
    const rows = await this.prisma.animal.findMany({
      where: {
        status: { in: [...OFFERED] },
        species,
        anonymizedAt: null,
        withdrawnAt: null,
        shelter: { is: { status: 'ACTIVE', verification: { is: { status: 'APPROVED' } } } },
        ...(after && {
          OR: [
            { createdAt: { lt: after.createdAt } },
            { createdAt: after.createdAt, id: { lt: after.id } },
          ],
        }),
      },
      include: {
        shortCode: { select: { code: true } },
        photos: { orderBy: { position: 'asc' }, take: 1 },
        shelter: { select: { id: true, name: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: ADOPTION_PAGE_SIZE + 1,
    });
    const shown = rows.slice(0, ADOPTION_PAGE_SIZE);
    const last = shown.at(-1);
    return new Page(
      shown.map((animal) => ({
        code: codeOf(animal.shortCode),
        status: animal.status as (typeof OFFERED)[number],
        name: animal.name,
        species: animal.species,
        colors: animal.colors,
        breedKey: animal.breedKey,
        size: animal.size,
        sex: animal.sex,
        approxAgeMonths: animal.approxAgeMonths,
        photo: animal.photos[0] ? publicPhoto(animal.photos[0], this.storage) : null,
        shelter: animal.shelter!,
      })),
      rows.length > ADOPTION_PAGE_SIZE && last ? encodeCursor(last) : null,
    );
  }
}
