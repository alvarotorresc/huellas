// What each picture says, from what anybody may already read of a report, a sighting or
// a shelter. Something that is not public any more has no picture at all.
import { DEFAULT_LOCALE } from '@huellas/shared';
import type { Locale, PhotoDto, PublicShelterPage, PublicSighting } from '@huellas/shared';
import type { OpenPublicLostReport } from '@huellas/shared';
import { createTranslator } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { headFirst } from '../animal/photo';
import { momentText, timeZoneAt } from '../animal/time';
import { PICTURE } from './Card';
import type { CardContent } from './Card';
import { capitalized, drawable } from './words';

type Words = Omit<CardContent, 'photo'>;

/** The first photo that may be shown to somebody who did not ask to see it. */
export const showable = (photos: (PhotoDto | null)[]): PhotoDto | undefined =>
  photos.find((photo) => photo !== null && !photo.sensitive) ?? undefined;

async function translator(locale: Locale) {
  return createTranslator({
    locale,
    messages: await getMessages({ locale }),
    namespace: 'preview',
  });
}

const sexOf = (sex: PublicSighting['sex']) => (sex === 'FEMALE' ? 'female' : 'other');

/** The parts of a moment that are said apart: `Martes`, `22`, `22 de diciembre`. */
function dateParts(iso: string, point: PublicSighting['location']) {
  const say = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('es-ES', { timeZone: timeZoneAt(point), ...options }).format(
      new Date(iso),
    );
  return {
    weekday: capitalized(say({ weekday: 'long' })),
    number: say({ day: 'numeric' }),
    date: say({ day: 'numeric', month: 'long' }),
  };
}

const present = (lines: (string | null)[]) => lines.filter((line) => line !== null);

export async function reportWords(
  report: OpenPublicLostReport,
  locale: Locale = DEFAULT_LOCALE,
): Promise<Words> {
  const t = await translator(locale);
  const sex = sexOf(report.sex);
  return {
    look: 'lost',
    word: t('lost', { sex }),
    name: drawable(report.name) ?? t('animal', { species: report.species, sex }),
    lines: present([
      drawable(report.areaLabel),
      t('day', dateParts(report.lostAt, report.location)),
    ]),
    species: report.species,
  };
}

export async function sightingWords(
  sighting: PublicSighting,
  locale: Locale = DEFAULT_LOCALE,
): Promise<Words> {
  const t = await translator(locale);
  const sex = sexOf(sighting.sex);
  const parts = dateParts(sighting.occurredAt, sighting.location);
  const { time, oneOClock } = momentText(sighting.occurredAt, sighting.location);
  return {
    look: sighting.inCustody ? 'found' : 'seen',
    word: t(sighting.inCustody ? 'found' : 'seen', { sex }),
    name: t('animal', { species: sighting.species, sex }),
    lines: present([
      drawable(sighting.areaLabel),
      sighting.inCustody ? t('day', parts) : t('dayAndTime', { ...parts, time, oneOClock }),
    ]),
    species: sighting.species,
  };
}

/** Over once it is closed or archived, though its page may still open for a time. */
export const isLive = ({ status }: PublicSighting): boolean =>
  status === 'ACTIVE' || status === 'CONFIRMED';

export async function shelterWords(
  { shelter, animals }: PublicShelterPage,
  locale: Locale = DEFAULT_LOCALE,
): Promise<Words> {
  const t = await translator(locale);
  return {
    look: 'shelter',
    name: drawable(shelter.name) ?? t('animal', { species: 'DOG', sex: 'other' }),
    lines: [t('shelter')],
    species: animals[0]?.species ?? 'DOG',
  };
}

/** One of those it has in adoption, or else one that waits for its family. */
export function shelterPhoto({ animals, sightings }: PublicShelterPage): PhotoDto | undefined {
  const offered = animals.filter(({ status }) => status !== 'ADOPTED');
  const photo = showable([
    ...offered.map((animal) => showable(animal.photos) ?? null),
    ...sightings.map((sighting) => sighting.photo),
  ]);
  return photo && { ...photo, focal: headFirst(photo).focal ?? photo.focal };
}

/** The picture as the page announces it, with what it says for who cannot see it. */
export async function picture(url: string, words: Words, locale: Locale) {
  const t = await translator(locale);
  return {
    ...PICTURE,
    url,
    type: 'image/jpeg',
    alt: words.word
      ? t('pictureAlt', { word: words.word, name: words.name, details: words.lines.join('. ') })
      : words.name,
  };
}
