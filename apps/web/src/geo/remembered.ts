// The area somebody looked at last, so that it need not be asked for again. Kept
// on the device and rounded to about a kilometre: it is not a place of anybody.
import { z } from 'zod';
import { readStored, removeStored, writeStored } from '../api/storage';

const NAME = 'area';

const areaSchema = z.object({ lat: z.number(), lng: z.number(), label: z.string().optional() });
export type Area = z.infer<typeof areaSchema>;

const round = (value: number) => Math.round(value * 100) / 100;

export function rememberArea({ lat, lng, label }: Area): void {
  writeStored(NAME, JSON.stringify({ lat: round(lat), lng: round(lng), label }));
  listeners.forEach((changed) => changed());
}

export function forgetArea(): void {
  removeStored(NAME);
  listeners.forEach((changed) => changed());
}

export function parseArea(stored: string | null): Area | null {
  if (!stored) return null;
  try {
    return areaSchema.parse(JSON.parse(stored));
  } catch {
    return null;
  }
}

export const rememberedArea = (): Area | null => parseArea(readStored(NAME));

const listeners = new Set<() => void>();

/** Tells whoever shows the area that it changed. */
export function subscribeArea(changed: () => void): () => void {
  listeners.add(changed);
  return () => listeners.delete(changed);
}

export const rememberedAreaText = (): string | null => readStored(NAME);
