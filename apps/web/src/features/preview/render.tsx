import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { Card, HALF, PICTURE } from './Card';
import type { CardContent } from './Card';

// The typeface of the web is variable and in a format that the drawing cannot read.
// Each address is written whole: that is how the build knows which files to carry.
const readFaces = () =>
  Promise.all([
    readFile(
      new URL(
        '../../../node_modules/@fontsource/gabarito/files/gabarito-latin-600-normal.woff',
        import.meta.url,
      ),
    ),
    readFile(
      new URL(
        '../../../node_modules/@fontsource/gabarito/files/gabarito-latin-800-normal.woff',
        import.meta.url,
      ),
    ),
    readFile(
      new URL(
        '../../../node_modules/@fontsource/gabarito/files/gabarito-latin-900-normal.woff',
        import.meta.url,
      ),
    ),
  ]);

let faces: ReturnType<typeof readFaces> | undefined;

/** Read once, the first time that something is drawn. */
async function fonts() {
  const [text, name, word] = await (faces ??= readFaces());
  return [
    { name: 'Gabarito', weight: 600 as const, data: text },
    { name: 'Gabarito', weight: 800 as const, data: name },
    { name: 'Gabarito', weight: 900 as const, data: word },
  ];
}

/** A JPEG, which every messaging application reads and stays light with a photo. */
export async function pictureOf(
  content: Omit<CardContent, 'photo'>,
  photo: Buffer | null,
): Promise<Response> {
  const card = new ImageResponse(<Card {...content} photo={photo !== null} />, {
    ...PICTURE,
    fonts: await fonts(),
  });
  const image = await sharp(Buffer.from(await card.arrayBuffer()))
    .composite(photo ? [{ input: photo, left: 0, top: 0 }] : [])
    .jpeg({ quality: 84 })
    .toBuffer();

  // Nobody may keep it: a photo that is taken down has to stop being served now.
  return new Response(new Uint8Array(image), {
    headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' },
  });
}

export const PHOTO_SIZE = [HALF, PICTURE.height] as const;
