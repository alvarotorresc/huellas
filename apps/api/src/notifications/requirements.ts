import { NOTIFICATION_TEXTS } from '@huellas/shared';
import type { PushKey } from '@huellas/shared';
import type { EntityType, NotificationKey } from '../generated/prisma/client.js';
import { EMAIL_TEXTS } from './email-texts.es.js';

/**
 * What each key has to come with. `entity` is what the message is about, and
 * `params` are the identifiers its text needs that cannot be found from it.
 * See README.md next to this file.
 */
export const REQUIREMENTS: Record<NotificationKey, { entity?: EntityType; params?: string[] }> = {
  LOGIN_CODE: { entity: 'AUTH_CHALLENGE' },
  LOGIN_LINK: { entity: 'AUTH_CHALLENGE' },
  ACCOUNT_DELETED_SUMMARY: {},
  SIGHTING_LINKED: { entity: 'SIGHTING', params: ['lostReportId'] },
  STRONG_MATCH: { entity: 'SIGHTING', params: ['lostReportId'] },
  REPORT_REMINDER: { entity: 'LOST_REPORT' },
  REPORT_ARCHIVED: { entity: 'LOST_REPORT' },
  LINKED_SIGHTING_UPDATED: { entity: 'SIGHTING', params: ['lostReportId'] },
  SIGHTING_MAGIC_LINK: { entity: 'SIGHTING', params: ['token'] },
  SIGHTING_CONFIRMED: { entity: 'SIGHTING', params: ['lostReportId'] },
  SIGHTING_CONFIRMATION_REVERTED: { entity: 'SIGHTING' },
  REPORT_CLOSED_THANKS: { entity: 'LOST_REPORT' },
  CUSTODY_CHECK: { entity: 'SIGHTING' },
  TRANSFER_RESOLVED: { entity: 'TRANSFER' },
  ANIMAL_NOW_AT_SHELTER: { entity: 'SIGHTING', params: ['lostReportId', 'shelterId'] },
  ZONE_NEW_REPORT: { entity: 'LOST_REPORT', params: ['zoneId'] },
  ZONE_NEW_SIGHTING: { entity: 'SIGHTING', params: ['zoneId'] },
  ZONE_QUIET_DIGEST: { entity: 'ZONE_DIGEST', params: ['lost', 'seen', 'zoneIds'] },
  SHELTER_MEMBER_INVITE: { entity: 'MEMBERSHIP' },
  TRANSFER_REQUESTED: { entity: 'TRANSFER' },
  SHELTER_CLAIM_REQUESTED: { entity: 'SIGHTING', params: ['lostReportId'] },
  SHELTER_CLAIM_ANSWERED: { entity: 'SIGHTING', params: ['lostReportId', 'shelterId'] },
  SHELTER_REPORT_MATCH: { entity: 'SIGHTING' },
  SHELTER_ANIMAL_RECLAIMED: { entity: 'ANIMAL' },
  SHELTER_ADOPTION_INTEREST: { entity: 'INTEREST' },
  SHELTER_FROZEN: { entity: 'SHELTER' },
  VERIFICATION_RESOLVED: { entity: 'VERIFICATION' },
  ADOPTION_TRANSFER_CODE: { entity: 'TRANSFER', params: ['token'] },
  ADMIN_ACCOUNT_FLAGGED: { entity: 'COMPLAINT' },
  CONTENT_REMOVED: { entity: 'COMPLAINT' },
  CONTACT_PERMISSION_REQUESTED: { entity: 'SIGHTING', params: ['lostReportId', 'token'] },
  CONTACT_PERMISSION_GRANTED: { entity: 'SIGHTING', params: ['lostReportId'] },
};

/** The ways a key can be worded, or nothing when it has a single text. */
export function variantsOf(key: NotificationKey): string[] | undefined {
  // The email and the push of a key are worded apart: a variant of either counts.
  const wordings = [EMAIL_TEXTS[key], NOTIFICATION_TEXTS.es[key as PushKey]].filter(
    (texts) => texts && !('subject' in texts) && !('title' in texts),
  );
  if (wordings.length === 0) return undefined;
  return [...new Set(wordings.flatMap((texts) => Object.keys(texts!)))];
}

/** Never stored as written: they are encrypted until the message is sent. */
export const SECRET_PARAMS = ['code', 'token', 'email'];

// An identifier, an enum value, a number or a list of them. Never a sentence.
const IDENTIFIER = /^[\w-]{1,64}(?:,[\w-]{1,64})*$/;

/** A request that is wrong is a defect of the caller, so it throws. */
export function assertValidRequest(request: {
  key: NotificationKey;
  recipient: object | null;
  entity: { type: EntityType } | null;
  params?: Record<string, string>;
}): void {
  const { key, recipient, entity, params = {} } = request;
  const required = REQUIREMENTS[key];
  const problem = (what: string) => new Error(`Invalid ${key} notification: ${what}`);

  if (required.entity && entity?.type !== required.entity) {
    throw problem(`the entity is a ${required.entity}`);
  }
  for (const name of required.params ?? []) {
    if (!params[name]) throw problem(`missing param "${name}"`);
  }
  for (const [name, value] of Object.entries(params)) {
    if (!SECRET_PARAMS.includes(name) && !IDENTIFIER.test(value)) {
      throw problem(`param "${name}" is not an identifier`);
    }
  }
  const variants = variantsOf(key);
  if (variants && !variants.includes(params.variant ?? '')) {
    throw problem(`"variant" is one of ${variants.join(', ')}`);
  }
  const addressedByEntity = entity?.type === 'AUTH_CHALLENGE' || entity?.type === 'MEMBERSHIP';
  if (!recipient && !addressedByEntity && !params.email) throw problem('there is no recipient');
}
