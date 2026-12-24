// The answer to each address of a picture. What is not public any more has none, and
// it is asked every time: nothing here remembers what it drew.
import type { PhotoDto } from '@levy/shared';
import { loadReport } from '../report/load';
import { loadShelter } from '../shelters/load';
import type { CardContent } from './Card';
import { loadSighting } from './load';
import { photoFor } from './photo';
import {
  isLive,
  reportWords,
  shelterPhoto,
  shelterWords,
  showable,
  sightingWords,
} from './pictures';
import { PHOTO_SIZE, pictureOf } from './render';
import { turns } from './turns';

/** Two at a time, and ten more in a couple of seconds: enough for a link that travels. */
const drawing = turns(2, 10);

const none = () => new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });

async function draw(words: Omit<CardContent, 'photo'>, photo: PhotoDto | null | undefined) {
  const picture = await drawing(async () => pictureOf(words, await photoFor(photo, ...PHOTO_SIZE)));
  return (
    picture ??
    new Response(null, {
      status: 503,
      headers: { 'Cache-Control': 'no-store', 'Retry-After': '10' },
    })
  );
}

export async function reportPicture(code: string): Promise<Response> {
  const report = await loadReport(code);
  if (report?.state !== 'OPEN') return none();
  return draw(await reportWords(report), showable(report.photos));
}

export async function sightingPicture(id: string): Promise<Response> {
  const sighting = await loadSighting(id);
  if (!sighting || !isLive(sighting)) return none();
  return draw(await sightingWords(sighting), sighting.photo);
}

export async function shelterPicture(id: string): Promise<Response> {
  const page = await loadShelter(id);
  if (!page) return none();
  return draw(await shelterWords(page), shelterPhoto(page));
}
