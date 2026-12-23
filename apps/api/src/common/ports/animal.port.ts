import type { Actor } from '@huellas/shared';
import type {
  AnimalStatus,
  CoatLength,
  CollarColor,
  CollarStatus,
  Color,
  Mark,
  Sex,
  Size,
  Species,
} from '../../generated/prisma/client.js';
import type { Tx } from './tx.js';

export const ANIMAL_PORT = Symbol('AnimalPort');

export interface AnimalFields {
  species: Species;
  name?: string | null;
  breedKey?: string | null;
  size?: Size | null;
  sex?: Sex | null;
  colors?: Color[];
  coatLength?: CoatLength | null;
  collar?: CollarStatus | null;
  collarColor?: CollarColor | null;
  marks?: Mark[];
  marksNote?: string | null;
  chipNumber?: string | null;
}

export interface AnimalPort {
  /** Returns the identifier of the new animal. */
  createFromFields(tx: Tx, fields: AnimalFields, ownerUserId?: string): Promise<string>;
  /** Returns the identifier of the new animal, held by the shelter. */
  createFromSighting(tx: Tx, sightingId: string, shelterId: string): Promise<string>;
  setStatus(tx: Tx, animalId: string, to: AnimalStatus, actor: Actor): Promise<void>;
}
