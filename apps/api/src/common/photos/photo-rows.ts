// Rows of photos and the files behind them. Copies of a photo share their files.
import type { PrismaClient, Prisma } from '../../generated/prisma/client.js';
import type { PhotoStorage } from '../ports/photo-storage.port.js';
import type { Tx } from '../ports/tx.js';

/** Deletes photo rows and returns their storage keys, whose files may now be unused. */
export async function removePhotos(tx: Tx, where: Prisma.PhotoWhereInput): Promise<string[]> {
  const photos = await tx.photo.findMany({ where, select: { storageKey: true } });
  await tx.photo.deleteMany({ where });
  return photos.map((photo) => photo.storageKey);
}

/** Removes the files that no row uses any more. Call it after the commit. */
export async function deleteUnusedFiles(
  prisma: Pick<PrismaClient, 'photo'>,
  storage: PhotoStorage,
  storageKeys: string[],
): Promise<void> {
  for (const storageKey of new Set(storageKeys)) {
    if ((await prisma.photo.count({ where: { storageKey } })) === 0) {
      await storage.delete(storageKey);
    }
  }
}

/** The same pictures for another owner: new rows over the same files. */
export function copyPhotos(
  photos: {
    position: number;
    storageKey: string;
    width: number;
    height: number;
    byteSize: number;
    focalX: number;
    focalY: number;
  }[],
) {
  return photos.map(({ position, storageKey, width, height, byteSize, focalX, focalY }) => ({
    position,
    storageKey,
    width,
    height,
    byteSize,
    focalX,
    focalY,
  }));
}
