import { createHash } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { Controller, Get, Inject, Param, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { z } from 'zod';
import { AppError } from '../common/app-error.js';
import { PHOTO_STORAGE } from '../common/ports/photo-storage.port.js';
import type { PhotoStorage } from '../common/ports/photo-storage.port.js';
import { PrismaService } from '../database/prisma.service.js';
import { isPhotoVariant } from './disk-photo-storage.js';
import { hasValidSignature } from './media-url.js';
import { PHOTO_WITH_OWNER, TAKEN_DOWN, isPhotoPublic } from './photo-visibility.js';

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
    @Req() request: Request,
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

    const { storageKey } = photo;
    const takenDown = await this.prisma.photo.count({ where: { storageKey, OR: TAKEN_DOWN } });
    if (takenDown > 0) throw notFound;

    const isPublic = isPhotoPublic(photo, new Date());
    if (!isPublic && !hasValidSignature(this.urlSecret, photoId, variant, query)) throw notFound;

    response.set({
      // Kept by the browser, which asks every time whether it may still be shown:
      // what is taken down stops being seen at once.
      'Cache-Control': isPublic ? 'public, no-cache' : 'private, no-store',
      // The web and the Android applications show these images from their own origin.
      'Cross-Origin-Resource-Policy': 'cross-origin',
    });
    if (isPublic) {
      // Says whether the copy is the same without saying where the file is.
      const tag = createHash('sha256').update(`${storageKey}/${variant}`).digest('base64url');
      response.set('ETag', `"${tag.slice(0, 22)}"`);
      if (request.headers['if-none-match'] === response.getHeader('ETag')) {
        response.status(304).end();
        return;
      }
    }

    const file = await this.storage.get(storageKey, variant);
    response.set('Content-Type', 'image/webp');
    try {
      await pipeline(file, response);
    } catch (error) {
      // Usually the client went away. The response has started, so nothing else
      // can be answered.
      this.logger.warn({ err: error }, 'Photo not sent completely');
    }
  }
}
