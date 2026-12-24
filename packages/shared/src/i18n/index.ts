import type { ErrorCode } from '../api/errors.js';
import type { WarningKey } from '../api/warnings.js';
import type { DistanceBand, TimeBand } from '../geo/bands.js';
import type { Attribute } from '../matching/constants.js';
import type {
  CloseReason,
  CoatLength,
  CollarColor,
  CollarStatus,
  Color,
  ComplaintReason,
  ContactRequestState,
  CurrentLocation,
  Mark,
  NotificationKey,
  Sex,
  ShelterKind,
  Size,
  Species,
} from '../domain/enums.js';
import type { Locale } from '../locales.js';
import esCatalogs from './es/catalogs.json' with { type: 'json' };
import esContact from './es/contact.json' with { type: 'json' };
import esErrors from './es/errors.json' with { type: 'json' };
import esMatching from './es/matching.json' with { type: 'json' };
import esNotifications from './es/notifications.json' with { type: 'json' };
import esPublic from './es/public.json' with { type: 'json' };
import esWarnings from './es/warnings.json' with { type: 'json' };

export { formatText } from './format.js';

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

type SimilarItem = 'color' | 'colors' | 'size' | 'coatLength' | 'sex' | 'breed' | 'marks';

export interface MatchingTexts {
  species: string;
  onlySpecies: string;
  matched: string;
  partialOne: string;
  partialMany: string;
  mismatchedOne: string;
  mismatchedMany: string;
  and: string;
  attributes: Record<Attribute, { name: string; withArticle: string; plural: boolean }>;
  distance: Record<DistanceBand, string>;
  time: Record<TimeBand, string>;
  /** Seen before the loss by more than the hours of doubt about its moment. */
  longBefore: string;
  sameChip: string;
  sameChipNamed: string;
  nearAndRecent: string;
  reasons: Record<
    | 'SPECIES'
    | 'BEFORE_LOSS'
    | 'TOO_FAR'
    | 'DIFFERENT_CHIP'
    | 'NOT_COMPARABLE'
    | 'CONFIRMED_ELSEWHERE'
    | 'OWN_SIGHTING',
    string
  >;
  similar: Record<SimilarItem, { same: string; name: string }> & {
    sentence: string;
    noCollar: string;
    collar: string;
    collarColor: string;
  };
}

export const MATCHING_TEXTS: Record<Locale, MatchingTexts> = { es: esMatching };

export interface Message {
  title: string;
  body: string;
}

/** What a push says: short, since it is read on a locked screen. */
export interface PushText extends Message {
  /** The body for when the screen it opens has no photo to look at. */
  bodyWithoutPhoto?: string;
  /** Its buttons. They only open a screen. */
  actions?: string[];
}

/** Keys that only go by email, and so have no push to word. */
type EmailOnlyKey =
  | 'LOGIN_CODE'
  | 'LOGIN_LINK'
  | 'ACCOUNT_DELETED_SUMMARY'
  | 'SIGHTING_MAGIC_LINK'
  | 'SHELTER_MEMBER_INVITE'
  | 'TRANSFER_REQUESTED'
  | 'SHELTER_CLAIM_REQUESTED'
  | 'SHELTER_REPORT_MATCH'
  | 'SHELTER_ANIMAL_RECLAIMED'
  | 'SHELTER_ADOPTION_INTEREST'
  | 'SHELTER_FROZEN'
  | 'VERIFICATION_RESOLVED'
  | 'ADOPTION_TRANSFER_CODE'
  | 'ADMIN_ACCOUNT_FLAGGED';

export type PushKey = Exclude<NotificationKey, EmailOnlyKey>;

/** Notifications worded differently depending on what happened or who reads. */
interface MessageVariants {
  REPORT_REMINDER: 'first' | 'second';
  SHELTER_CLAIM_ANSWERED: 'accepted' | 'rejected' | 'withdrawn';
  REPORT_CLOSED_THANKS: 'found' | 'other';
  TRANSFER_RESOLVED: 'accepted' | 'rejected' | 'expired' | 'returned';
  ZONE_NEW_SIGHTING: 'seen' | 'inCustody';
  CONTENT_REMOVED: 'report' | 'sighting';
}

export type NotificationTexts = Record<Exclude<PushKey, keyof MessageVariants>, PushText> & {
  [Key in keyof MessageVariants]: Record<MessageVariants[Key], PushText>;
};

/** Push notifications. Fill their placeholders with `formatText`. */
export const NOTIFICATION_TEXTS: Record<Locale, NotificationTexts> = { es: esNotifications };

/** What people read for each error code of the API. */
export const ERROR_MESSAGES: Record<Locale, Record<ErrorCode, string>> = { es: esErrors };

/** What is said about money is one sentence, the same wherever it is said. */
export const WARNING_TEXTS: Record<Locale, Record<WarningKey, string>> = { es: esWarnings };

/** What the owner of a report reads while, or after, a contact needs permission. */
export const CONTACT_REQUEST_TEXTS: Record<Locale, Record<ContactRequestState, string>> = {
  es: esContact,
};

/** What the page of a report that is no longer open says. */
export interface PublicPageTexts {
  closedFound: Message;
  closedOther: Message;
  notAvailable: Message;
}

export const PUBLIC_PAGE_TEXTS: Record<Locale, PublicPageTexts> = { es: esPublic };
