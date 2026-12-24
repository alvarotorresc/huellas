// The sightings published from this device, by identifier alone: opening the link
// of one of them asks nothing. Any other asks first.
import { readStored, removeStored, writeStored } from '../../api/storage';

const NAME = 'own-sightings';
const KEPT = 20;

function ownSightings(): string[] {
  try {
    const stored: unknown = JSON.parse(readStored(NAME) ?? '[]');
    return Array.isArray(stored) ? stored.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function rememberOwnSighting(id: string): void {
  const others = ownSightings().filter((each) => each !== id);
  writeStored(NAME, JSON.stringify([id, ...others].slice(0, KEPT)));
}

export const isOwnSighting = (id: string): boolean => ownSightings().includes(id);

export const forgetOwnSightings = (): void => removeStored(NAME);
