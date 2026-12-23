import { createHmac, timingSafeEqual } from 'node:crypto';
import type { PhotoVariant } from '../common/ports/photo-storage.port.js';

export const SIGNED_URL_SECONDS = 60 * 60;

function signature(secret: string, photoId: string, variant: PhotoVariant, expires: number) {
  return createHmac('sha256', secret)
    .update(`${photoId}/${variant}/${expires}`)
    .digest('base64url');
}

/** Address of a photo. A signed one also opens a photo that is not public, for an hour. */
export function mediaUrl(
  secret: string,
  photoId: string,
  variant: PhotoVariant,
  { signed }: { signed: boolean },
  now = Date.now(),
): string {
  const path = `/api/v1/media/${encodeURIComponent(photoId)}/${variant}`;
  if (!signed) return path;
  const expires = Math.floor(now / 1000) + SIGNED_URL_SECONDS;
  return `${path}?expires=${expires}&signature=${signature(secret, photoId, variant, expires)}`;
}

export function hasValidSignature(
  secret: string,
  photoId: string,
  variant: PhotoVariant,
  query: { expires?: unknown; signature?: unknown },
  now = Date.now(),
): boolean {
  if (typeof query.expires !== 'string' || typeof query.signature !== 'string') return false;
  const expires = Number(query.expires);
  if (!Number.isInteger(expires) || expires * 1000 < now) return false;

  const given = Buffer.from(query.signature);
  const expected = Buffer.from(signature(secret, photoId, variant, expires));
  return given.length === expected.length && timingSafeEqual(given, expected);
}
