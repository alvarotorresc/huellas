// Why a sighting was put in front of the owner, in two short lists.
import { formatText, MATCHING_TEXTS } from '@levy/shared';
import type { Attribute, Locale, OwnerMatch } from '@levy/shared';

export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export interface Reasons {
  agrees: string[];
  doubts: string[];
}

export function reasonsOf(
  { chip, score, explanation }: Pick<OwnerMatch, 'chip' | 'score' | 'explanation'>,
  { locale, name }: { locale: Locale; name: string },
): Reasons {
  const texts = MATCHING_TEXTS[locale];
  const agrees: string[] = [];
  const doubts: string[] = [];
  if (chip === 'SAME') agrees.push(formatText(texts.sameChipNamed, { name }));
  if (chip === 'DIFFERENT') doubts.push(texts.reasons.DIFFERENT_CHIP);
  if (!explanation) return { agrees, doubts };

  const { matched, partial, mismatched, distanceBand, timeBand } = explanation;
  const list = (items: string[]) => new Intl.ListFormat(locale).format(items);
  const clause = (attributes: Attribute[], one: string, many: string) => {
    const described = attributes.map((attribute) => texts.attributes[attribute]);
    if (described.length === 0) return;
    const plural = described.length > 1 || described[0]!.plural;
    const names = list(described.map((attribute) => attribute.withArticle));
    doubts.push(capital(formatText(plural ? many : one, { list: names })));
  };

  if (matched.length) {
    const names = [texts.species, ...matched.map((attribute) => texts.attributes[attribute].name)];
    agrees.push(formatText(texts.matched, { list: list(names) }));
  }
  clause(partial, texts.partialOne, texts.partialMany);
  clause(mismatched, texts.mismatchedOne, texts.mismatchedMany);

  const far = distanceBand === '5_10' || distanceBand === 'GT_10';
  (far ? doubts : agrees).push(capital(texts.distance[distanceBand]));
  // From before the loss and with a score, it is within the hours of doubt about the
  // moment: it counts in favour. Further back, only the chip or the owner put it here.
  const tooEarly = timeBand === 'BEFORE' && (score === null || chip === 'SAME');
  if (tooEarly) doubts.push(capital(texts.longBefore));
  else agrees.push(capital(texts.time[timeBand]));
  return { agrees, doubts };
}

/** A sighting without a neighbourhood is placed by how far it was. */
export function placeOf(
  { sighting, explanation }: Pick<OwnerMatch, 'sighting' | 'explanation'>,
  locale: Locale,
): string | undefined {
  if (sighting.areaLabel) return sighting.areaLabel;
  return explanation
    ? capital(MATCHING_TEXTS[locale].distance[explanation.distanceBand])
    : undefined;
}
