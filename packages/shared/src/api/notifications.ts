// Where a tap on a notification leads, and what happened in somebody's zones. A
// notification can be opened long after it was sent, so both say how things are now.
import { z } from 'zod';
import { ENTITY_TYPES, NOTIFICATION_KEYS, SPECIES } from '../domain/enums.js';
import { instant } from './fields.js';

/** `CURRENT` is as the notification said; the client words the others. */
export const NOTIFICATION_STATES = [
  'CURRENT',
  /** The animal is home. */
  'FOUND',
  'CLOSED',
  'ARCHIVED',
  /** The sighting was confirmed by the owner of this report. */
  'CONFIRMED',
  'CONFIRMED_ELSEWHERE',
  /** The pair has an answer already. */
  'DECIDED',
  /** The confirmation that was announced has been taken back. */
  'REVERTED',
  /** Not to be shown any more. */
  'UNAVAILABLE',
] as const;
export type NotificationState = (typeof NOTIFICATION_STATES)[number];

export const notificationDestinationSchema = z.strictObject({
  key: z.enum(NOTIFICATION_KEYS),
  /** The screen to open: one of the destinations of the notification rules. */
  destination: z.string(),
  state: z.enum(NOTIFICATION_STATES),
  reportId: z.uuid().optional(),
  reportCode: z.string().optional(),
  sightingId: z.uuid().optional(),
  matchId: z.uuid().optional(),
  /** For the list of zone alerts: from when to show it. */
  since: instant.optional(),
  /**
   * To answer whether a contact may be given. Only for the account that was asked,
   * since a push carries none: the message never holds it.
   */
  contactToken: z.string().optional(),
  /** For the screens of shelters and of the administration. */
  entity: z.strictObject({ type: z.enum(ENTITY_TYPES), id: z.uuid() }).optional(),
});
export type NotificationDestination = z.infer<typeof notificationDestinationSchema>;

const alert = {
  species: z.enum(SPECIES),
  areaLabel: z.string().nullable(),
  state: z.enum(NOTIFICATION_STATES),
  /** The zone it fell in, unless it has been removed since. */
  zoneName: z.string().nullable(),
  at: instant,
};

export const zoneAlertSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('REPORT'),
    code: z.string(),
    name: z.string().nullable(),
    ...alert,
  }),
  z.strictObject({
    type: z.literal('SIGHTING'),
    sightingId: z.uuid(),
    inCustody: z.boolean(),
    ...alert,
  }),
]);
export type ZoneAlert = z.infer<typeof zoneAlertSchema>;

export const zoneDigestQuerySchema = z.strictObject({
  /** Only what came in from this moment on. */
  since: z.iso.datetime({ offset: true }).optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type ZoneDigestQuery = z.output<typeof zoneDigestQuerySchema>;
