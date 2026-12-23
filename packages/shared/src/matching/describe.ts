// The sentences that let an owner see why something was suggested. They never
// carry an exact distance, a time or a chip number.
import { CATALOG_TEXTS, MATCHING_TEXTS, formatText } from '../i18n/index.js';
import { DEFAULT_LOCALE } from '../locales.js';
import { comparableMarks } from './attributes.js';
import { FILTERS } from './constants.js';
import type { Attribute } from './constants.js';
import type { FilterFailure, ScoreResult, Traits } from './types.js';

const texts = MATCHING_TEXTS[DEFAULT_LOCALE];

/** "a, b y c" */
function list(items: string[]): string {
  const last = items.at(-1) ?? '';
  return items.length > 1 ? `${items.slice(0, -1).join(', ')} ${texts.and} ${last}` : last;
}

function clause(attributes: Attribute[], one: string, many: string): string[] {
  if (attributes.length === 0) return [];

  const described = attributes.map((attribute) => texts.attributes[attribute]);
  const plural = described.length > 1 || described.some((attribute) => attribute.plural);
  const names = list(described.map((attribute) => attribute.withArticle));
  return [formatText(plural ? many : one, { list: names })];
}

/**
 * What agrees, what does not, how far and how long after. `null` when the pair
 * was ruled out: `describeFilterFailure` says why.
 */
export function describeMatch(
  { score, chip, explanation }: ScoreResult,
  { animalName }: { animalName?: string } = {},
): string | null {
  const { minimal, matched, partial, mismatched, distanceBand, timeBand } = explanation;
  if (score === null) return minimal ? texts.reasons.NOT_COMPARABLE : null;
  if (chip === 'SAME') {
    return animalName ? formatText(texts.sameChipNamed, { name: animalName }) : texts.sameChip;
  }

  const names = [texts.species, ...matched.map((attribute) => texts.attributes[attribute].name)];
  const sentence = minimal
    ? texts.nearAndRecent
    : [
        matched.length ? formatText(texts.matched, { list: list(names) }) : texts.onlySpecies,
        ...clause(partial, texts.partialOne, texts.partialMany),
        ...clause(mismatched, texts.mismatchedOne, texts.mismatchedMany),
        texts.distance[distanceBand],
        `${texts.time[timeBand]}.`,
      ].join('; ');

  return chip === 'DIFFERENT' ? `${texts.reasons.DIFFERENT_CHIP} ${sentence}` : sentence;
}

export function describeFilterFailure(
  failure: FilterFailure,
  report: Pick<Traits, 'species'>,
  sighting: Pick<Traits, 'species'>,
): string {
  const species = CATALOG_TEXTS[DEFAULT_LOCALE].species;

  return formatText(texts.reasons[failure], {
    report: species[report.species].toLowerCase(),
    sighting: species[sighting.species].toLowerCase(),
    km: FILTERS.maxDistanceMeters / 1000,
  });
}

const sameSet = <Value>(a: Set<Value>, b: Set<Value>) =>
  a.size > 0 && a.size === b.size && [...a].every((value) => b.has(value));

const sameValue = <Value>(a: Value | null, b: Value | null) => a !== null && a === b;

/**
 * What a sighting shares with the one just confirmed. Attributes only: a
 * distance or a delay would give away where the second one was seen.
 */
export function describeSimilarSighting(confirmed: Traits, other: Traits): string | null {
  const { similar } = texts;
  const colors = new Set(confirmed.colors);
  const shared = [
    sameSet(colors, new Set(other.colors)) && (colors.size > 1 ? similar.colors : similar.color),
    sameValue(confirmed.size, other.size) && similar.size,
    sameValue(confirmed.coatLength, other.coatLength) && similar.coatLength,
    sameValue(confirmed.sex, other.sex) && similar.sex,
    sameValue(confirmed.breedKey, other.breedKey) && similar.breed,
    sameSet(comparableMarks(confirmed.marks), comparableMarks(other.marks)) && similar.marks,
  ].filter((item) => item !== false);

  const parts: string[] = [];
  const [first] = shared;
  if (first) parts.push(`${first.same} ${list(shared.map((item) => item.name))}`);

  if (sameValue(confirmed.collar, other.collar)) {
    if (confirmed.collar === 'NO') parts.push(similar.noCollar);
    else if (sameValue(confirmed.collarColor, other.collarColor)) parts.push(similar.collarColor);
    else parts.push(similar.collar);
  }

  return parts.length ? formatText(similar.sentence, { list: parts.join(', ') }) : null;
}
