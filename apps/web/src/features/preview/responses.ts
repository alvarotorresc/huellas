// The answer to each address of a picture. What is not public any more has none, and
// it is asked every time: nothing here remembers what it drew.
import { loadReport } from '../report/load';
import { loadShelter } from '../shelters/load';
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

const none = () => new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });

export async function reportPicture(code: string): Promise<Response> {
  const report = await loadReport(code);
  if (report?.state !== 'OPEN') return none();
  return pictureOf(
    await reportWords(report),
    await photoFor(showable(report.photos), ...PHOTO_SIZE),
  );
}

export async function sightingPicture(id: string): Promise<Response> {
  const sighting = await loadSighting(id);
  if (!sighting || !isLive(sighting)) return none();
  return pictureOf(await sightingWords(sighting), await photoFor(sighting.photo, ...PHOTO_SIZE));
}

export async function shelterPicture(id: string): Promise<Response> {
  const page = await loadShelter(id);
  if (!page) return none();
  return pictureOf(await shelterWords(page), await photoFor(shelterPhoto(page), ...PHOTO_SIZE));
}
