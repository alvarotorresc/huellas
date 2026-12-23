import { pipeline } from 'node:stream/promises';
import { Controller, Get, Inject, Param, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { z } from 'zod';
import { AppError } from '../common/app-error.js';
import { PHOTO_STORAGE } from '../common/ports/photo-storage.port.js';
import type { PhotoStorage } from '../common/ports/photo-storage.port.js';
import { PrismaService } from '../database/prisma.service.js';
import { isPhotoVariant } from './disk-photo-storage.js';
import { hasValidSignature } from './media-url.js';
import { PHOTO_WITH_OWNER, isPhotoPublic } from './photo-visibility.js';

export const MEDIA_URL_SECRET = Symbol('MediaUrlSecret');

@Controller('v1/media')
export class MediaController {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(PHOTO_STORAGE) private readonly storage: PhotoStorage,
    @Inject(MEDIA_URL_SECRET) private readonly urlSecret: string,
    private readonly logger: PinoLogger,
  ) {}

  @Get(':photoId/:variant')
  async serve(
    @Param('photoId') photoId: string,
    @Param('variant') variant: string,
    @Query() query: Record<string, unknown>,
    @Res() response: Response,
  ): Promise<void> {
    // A photo that does not exist and one that may not be seen answer the same.
    const notFound = new AppError('NOT_FOUND', 404);
    if (!z.uuid().safeParse(photoId).success || !isPhotoVariant(variant)) throw notFound;

    const photo = await this.prisma.photo.findUnique({
      where: { id: photoId },
      select: PHOTO_WITH_OWNER,
    });
    if (!photo) throw notFound;

    const isPublic = isPhotoPublic(photo, new Date());
    if (!isPublic && !hasValidSignature(this.urlSecret, photoId, variant, query)) throw notFound;

    const file = await this.storage.get(photo.storageKey, variant);
    response.set({
      'Content-Type': 'image/webp',
      'Cache-Control': isPublic ? 'public, max-age=3600' : 'private, no-store',
      // The web and the Android applications show these images from their own origin.
      'Cross-Origin-Resource-Policy': 'cross-origin',
    });
    try {
      await pipeline(file, response);
    } catch (error) {
      // Usually the client went away. The response has started, so nothing else
      // can be answered.
      this.logger.warn({ err: error }, 'Photo not sent completely');
    }
  }
}
