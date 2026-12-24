// The picture of a link preview. Messaging applications do not all read WebP, so
// the photo is served again as a square JPEG around the face.
import type { OpenPublicLostReport } from '@huellas/shared';
import sharp from 'sharp';
import { apiCallUrl } from '../../api/config';
import { loadReport } from './load';
import { PREVIEW_SIZE } from './metadata';

/** The largest square of the picture with the face as central as it can be. */
export function squareAround(width: number, height: number, focal: { x: number; y: number }) {
  const side = Math.min(width, height);
  const start = (at: number, length: number) =>
    Math.round(Math.min(length - side, Math.max(0, at * length - side / 2)));
  return { left: start(focal.x, width), top: start(focal.y, height), width: side, height: side };
}

async function jpegOf([photo]: OpenPublicLostReport['photos']): Promise<Buffer | null> {
  if (!photo) return null;
  const response = await fetch(new URL(photo.urls.full, apiCallUrl()), {
    cache: 'no-store',
  });
  if (!response.ok) return null;
  const picture = sharp(Buffer.from(await response.arrayBuffer()));
  const { width, height } = await picture.metadata();
  return picture
    .extract(squareAround(width, height, photo.focal))
    .resize(PREVIEW_SIZE, PREVIEW_SIZE, { withoutEnlargement: true })
    .jpeg({ quality: 82 })
    .toBuffer();
}

export async function previewImage(segment: string): Promise<Response> {
  const report = await loadReport(segment);
  const image = report?.state === 'OPEN' ? await jpegOf(report.photos) : null;
  if (!image) return new Response(null, { status: 404 });

  // Nobody may keep it: a photo that is taken down has to stop being served now.
  return new Response(new Uint8Array(image), {
    headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' },
  });
}
