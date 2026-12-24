// What a card of the directory says about the animals of each shelter, read for a
// whole page at once. It counts what the page of the shelter lists, and its photo
// is one that the page shows to anybody.
import type { Tx } from '../common/ports/tx.js';

export interface CardFacts {
  id: string;
  adoptionCount: number;
  waitingCount: number;
  photo: {
    id: string;
    width: number;
    height: number;
    focalX: number;
    focalY: number;
    sensitive: boolean;
  } | null;
}

export function cardFacts(tx: Tx, shelterIds: string[]): Promise<CardFacts[]> {
  return tx.$queryRaw<CardFacts[]>`
    WITH page AS (SELECT unnest(${shelterIds}::uuid[]) AS shelter_id),
    adoptable AS (
      SELECT a.id, a.shelter_id, a.created_at AS listed_at
      FROM animals a JOIN page USING (shelter_id)
      WHERE a.status IN ('ADOPTION_AVAILABLE', 'ADOPTION_RESERVED')
        AND a.anonymized_at IS NULL AND a.withdrawn_at IS NULL
    ),
    waiting AS (
      SELECT g.id, g.shelter_id, g.published_at AS listed_at
      FROM sightings g JOIN page USING (shelter_id)
      LEFT JOIN animals a ON a.id = g.animal_id
      WHERE g.status IN ('ACTIVE', 'CONFIRMED') AND g.withdrawn_at IS NULL
        AND (a.id IS NULL
          OR a.status NOT IN ('ADOPTION_AVAILABLE', 'ADOPTION_RESERVED', 'ADOPTED'))
    ),
    -- One photo each: of an animal in adoption first, of the latest of them.
    faces AS (
      SELECT DISTINCT ON (shelter_id) shelter_id, photo_id
      FROM (
        SELECT o.shelter_id, p.id AS photo_id, 0 AS rank, o.listed_at, o.id AS owner, p.position
        FROM adoptable o JOIN photos p ON p.animal_id = o.id AND NOT p.sensitive
        UNION ALL
        SELECT o.shelter_id, p.id, 1, o.listed_at, o.id, p.position
        FROM waiting o JOIN photos p ON p.sighting_id = o.id AND NOT p.sensitive
      ) shown
      ORDER BY shelter_id, rank, listed_at DESC, owner DESC, position
    )
    SELECT page.shelter_id AS id,
      (SELECT count(*)::int FROM adoptable o WHERE o.shelter_id = page.shelter_id)
        AS "adoptionCount",
      (SELECT count(*)::int FROM waiting o WHERE o.shelter_id = page.shelter_id)
        AS "waitingCount",
      CASE WHEN p.id IS NOT NULL THEN json_build_object(
        'id', p.id, 'width', p.width, 'height', p.height,
        'focalX', p.focal_x, 'focalY', p.focal_y, 'sensitive', p.sensitive) END AS photo
    FROM page
    LEFT JOIN faces f USING (shelter_id)
    LEFT JOIN photos p ON p.id = f.photo_id`;
}
