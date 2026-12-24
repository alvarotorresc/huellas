// The photo of a picture to share, asked for again each time to the API, which is who
// knows whether it may still be seen.
import { PHOTO_MAX_BYTES } from '@huellas/shared';
import type { PhotoDto } from '@huellas/shared';
import sharp from 'sharp';
import { apiCallUrl } from '../../api/config';

const TIMEOUT_MS = 5000;
/** More than the API ever keeps of a photo, and far less than what could hurt. */
const MAX_PIXELS = 16_000_000;

/** The largest part of the photo with this shape and the face as central as it can be. */
export function cropAround(
  { width, height }: { width: number; height: number },
  focal: PhotoDto['focal'],
  ratio: number,
) {
  const cut = {
    width: Math.max(1, Math.min(width, Math.round(height * ratio))),
    height: Math.max(1, Math.min(height, Math.round(width / ratio))),
  };
  const start = (at: number, length: number, side: number) =>
    Math.round(Math.min(length - side, Math.max(0, at * length - side / 2)));
  return {
    ...cut,
    left: start(focal.x, width, cut.width),
    top: start(focal.y, height, cut.height),
  };
}

/** Only the photos of our API: nothing in an answer can send this server elsewhere. */
function addressOf(path: string): URL | null {
  const api = new URL(apiCallUrl());
  const address = new URL(path, api);
  return address.origin === api.origin && address.pathname.startsWith('/api/v1/media/')
    ? address
    : null;
}

async function download(address: URL): Promise<Buffer | null> {
  const response = await fetch(address, {
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok || !response.body) return null;

  const parts: Uint8Array[] = [];
  let bytes = 0;
  for await (const part of response.body as unknown as AsyncIterable<Uint8Array>) {
    bytes += part.length;
    // Leaving the loop closes the connection.
    if (bytes > PHOTO_MAX_BYTES) return null;
    parts.push(part);
  }
  return Buffer.concat(parts);
}

/** `null` when it cannot be shown, for whatever reason: the picture does without it. */
export async function photoFor(
  photo: PhotoDto | null | undefined,
  width: number,
  height: number,
): Promise<Buffer | null> {
  const address = photo && !photo.sensitive && addressOf(photo.urls.full);
  if (!address) return null;
  try {
    const bytes = await download(address);
    if (!bytes) return null;
    const picture = sharp(bytes, { limitInputPixels: MAX_PIXELS });
    return await picture
      .extract(cropAround(await picture.metadata(), photo.focal, width / height))
      .resize(width, height)
      .toBuffer();
  } catch {
    return null;
  }
}
