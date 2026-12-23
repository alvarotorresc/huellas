// Between what a person sends and the columns of a sighting, in both directions.
// The public point is not here: whoever writes the exact one derives it.
import type { CreateSighting } from '@huellas/shared';
import type { Sighting } from '../generated/prisma/client.js';
import type { Contact } from './sighting-contact.js';

export function columnsOf(data: CreateSighting) {
  return {
    species: data.species,
    inCustody: data.inCustody,
    currentLocation: data.currentLocation,
    occurredAt: data.occurredAt,
    exactLat: data.location.lat,
    exactLng: data.location.lng,
    locationSource: data.location.source,
    areaLabel: data.areaLabel,
    comment: data.comment,
    breedKey: data.breedKey,
    size: data.size,
    sex: data.sex,
    colors: data.colors,
    coatLength: data.coatLength,
    collar: data.collar,
    collarColor: data.collarColor,
    marks: data.marks,
    noMarksSeen: data.noMarksSeen,
    marksNote: data.marksNote,
    chipNumber: data.chipNumber,
  };
}

/** A stored sighting as its author would send it today, to apply an edit on top. */
export function inputOf(sighting: Sighting, contact: Contact | null): CreateSighting {
  return {
    species: sighting.species,
    inCustody: sighting.inCustody,
    currentLocation: sighting.currentLocation,
    occurredAt: sighting.occurredAt.toISOString(),
    location: {
      // Only an anonymised sighting has no place, and nobody can edit one.
      lat: sighting.exactLat!,
      lng: sighting.exactLng!,
      source: sighting.locationSource ?? 'DEVICE',
    },
    areaLabel: sighting.areaLabel,
    comment: sighting.comment,
    breedKey: sighting.breedKey,
    size: sighting.size,
    sex: sighting.sex,
    colors: sighting.colors,
    coatLength: sighting.coatLength,
    collar: sighting.collar,
    collarColor: sighting.collarColor,
    marks: sighting.marks,
    noMarksSeen: sighting.noMarksSeen,
    marksNote: sighting.marksNote,
    chipNumber: sighting.chipNumber,
    contact: contact ?? undefined,
  };
}
