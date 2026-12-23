import type { ExploreCard, MapPoint } from '@huellas/shared';
import type { MapItem } from '../../ui/map/MapView';
import { photoSource } from '../animal/photo';
import { cardKey } from '../animal/CardList';

const STATUS = { LOST: 'lost', SEEN: 'seen', IN_CUSTODY: 'inCustody' } as const;

export const pointKey = (point: MapPoint) =>
  point.type === 'LOST' ? point.code : point.sightingId;

/**
 * The markers of a map: every point, with the face and the name of the ones that
 * the list also has.
 */
export function markersOf(
  points: MapPoint[],
  cards: ExploreCard[],
  nameOf: (card: ExploreCard | MapPoint) => string,
): MapItem[] {
  const listed = new Map(cards.map((card) => [cardKey(card), card]));

  return points.map((point) => {
    const card = listed.get(pointKey(point));
    return {
      id: pointKey(point),
      point: { lat: point.lat, lng: point.lng },
      status: STATUS[point.type],
      species: point.species,
      name: nameOf(card ?? point),
      photo: card?.photo ? photoSource(card.photo, 'thumb') : undefined,
    };
  });
}

export const markersOfCards = (
  cards: ExploreCard[],
  nameOf: (card: ExploreCard) => string,
): MapItem[] =>
  cards.map((card) => ({
    id: cardKey(card),
    point: { lat: card.location.lat, lng: card.location.lng },
    status: STATUS[card.type],
    species: card.species,
    name: nameOf(card),
    photo: card.photo ? photoSource(card.photo, 'thumb') : undefined,
  }));
