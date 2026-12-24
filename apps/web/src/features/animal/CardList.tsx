// What is near: lost animals lead to their page, sightings open where the caller
// says.
import { MATCHING_TEXTS } from '@huellas/shared';
import type { ExploreCard } from '@huellas/shared';
import { useLocale, useTranslations } from 'next-intl';
import { ReportCard } from '../../ui/ReportCard';
import { useRoutes } from '../shell/routes';
import { useAnimalText, useWhen } from './describe';
import styles from './CardList.module.css';
import { photoSource } from './photo';

const STATUS = { LOST: 'lost', SEEN: 'seen', IN_CUSTODY: 'inCustody' } as const;

export const cardKey = (card: ExploreCard) => (card.type === 'LOST' ? card.code : card.sightingId);

interface Props {
  cards: ExploreCard[];
  /** Opens a sighting in place. Without it, the card links to the map. */
  onSelectSighting?: (id: string) => void;
  /** Leaves the distance out when it was not measured from anywhere chosen. */
  distances?: boolean;
  /** How many of the first cards are in sight at once, with no scrolling. */
  inSight?: number;
  /** Side by side, with the photo on top, where the page is wide. */
  grid?: boolean;
}

export function CardList({
  cards,
  onSelectSighting,
  distances = true,
  inSight = 0,
  grid = false,
}: Props) {
  const locale = useLocale();
  const t = useTranslations('explore');
  const routes = useRoutes();
  const text = useAnimalText();
  const when = useWhen();

  return (
    <ul className={grid ? styles.grid : styles.list}>
      {cards.map((card, index) => {
        const name = card.type === 'LOST' ? card.name : null;
        // The figure and its unit stay together when the line wraps.
        const distance = MATCHING_TEXTS[locale].distance[card.distanceBand].replace(
          ' km',
          '\u00a0km',
        );
        const place = distances
          ? card.areaLabel
            ? t('distance', { place: card.areaLabel, distance })
            : distance
          : (card.areaLabel ?? '');
        const open =
          card.type === 'LOST'
            ? { href: routes.report(card.code) }
            : onSelectSighting
              ? { onSelect: () => onSelectSighting(card.sightingId) }
              : { href: routes.exploreSighting(card.sightingId) };

        return (
          <li key={cardKey(card)}>
            <ReportCard
              status={STATUS[card.type]}
              name={text.titleOf(
                { species: card.species, name },
                card.type === 'LOST' ? undefined : card.type,
              )}
              description={text.summary(card)}
              place={place}
              time={when.short(card.occurredAt, card.location)}
              photo={card.photo ? photoSource(card.photo, 'thumb') : undefined}
              species={card.species}
              priority={index < inSight}
              layout={grid ? 'tile' : 'row'}
              {...open}
            />
          </li>
        );
      })}
    </ul>
  );
}
