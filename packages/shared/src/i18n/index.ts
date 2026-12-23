import type {
  CloseReason,
  CoatLength,
  CollarColor,
  CollarStatus,
  Color,
  ComplaintReason,
  CurrentLocation,
  Mark,
  Sex,
  ShelterKind,
  Size,
  Species,
} from '../domain/enums.js';
import type { Locale } from '../locales.js';
import esCatalogs from './es/catalogs.json' with { type: 'json' };
import esText from './es/text.json' with { type: 'json' };

/** A question of a form: its answers and the one for "I do not know". */
interface Choices<Key extends string> {
  absent: string;
  values: Record<Key, string>;
}

export interface CatalogTexts {
  species: Record<Species, string>;
  sizes: Choices<Size> & { help: Record<Species, Record<Size, string>> };
  sexes: Choices<Sex>;
  colors: Choices<Color> & { help: Partial<Record<Color, string>> };
  collarColors: Choices<CollarColor>;
  coatLengths: Choices<CoatLength>;
  collar: Choices<CollarStatus>;
  marks: Choices<Mark> & { none: string };
  breeds: { absent: string } & Record<Species, Record<string, string>>;
  currentLocations: Record<CurrentLocation, string>;
  closeReasons: Record<CloseReason, string>;
  shelterKinds: Record<ShelterKind, string>;
  adoptionStatuses: Record<'ADOPTION_AVAILABLE' | 'ADOPTION_RESERVED' | 'ADOPTED', string>;
  complaintReasons: Record<ComplaintReason, string>;
}

export const CATALOG_TEXTS: Record<Locale, CatalogTexts> = { es: esCatalogs };

/** Texts about free text fields. */
export const TEXT_FIELD_TEXTS: Record<Locale, { contactInText: string }> = { es: esText };
