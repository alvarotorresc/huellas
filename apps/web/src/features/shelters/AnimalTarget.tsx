'use client';

// Arriving at the page of a shelter from an animal of the list goes to that animal,
// also where the page is only read once in the browser.
import { useHashTarget } from './useHashTarget';

const isAnimal = (hash: string) => hash.startsWith('animal-');

export function AnimalTarget() {
  useHashTarget(isAnimal, true);
  return null;
}
