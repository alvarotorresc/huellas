// Shelters: asking to be one, the profile its members keep, who those members are
// and what anybody sees of them.
import { z } from 'zod';
import {
  MEMBER_STATUSES,
  SHELTER_KINDS,
  SHELTER_STATUSES,
  VERIFICATION_STATUSES,
} from '../domain/enums.js';
import { listedShelterAnimalSchema } from './adoption.js';
import { instant, latLng, phoneNumber, publicText } from './fields.js';
import { photoSchema } from './photos.js';
import { publicSightingSchema } from './public.js';

const emailAddress = z
  .email()
  .max(254)
  .transform((email) => email.toLowerCase());

const webAddress = z.url({ protocol: /^https?$/ }).max(200);

/** Written by the shelter about itself. Its contact is public on purpose. */
const freeText = (maxLength: number) =>
  z
    .string()
    .trim()
    .max(maxLength)
    .transform((text) => text || null)
    .nullable();

/** It goes in public and in the invitations, so it says no contact nor link. */
const shelterName = publicText(100).min(2);
/** The seat of an organisation, published as it is: it is nobody's home. */
const address = z.string().trim().min(5).max(200);

/** What a shelter says it needs. The database holds the same limits. */
export const SHELTER_NEED_LIMITS = { items: 6, title: 60, detail: 140 } as const;

/** The database cannot hold this character nor look for it. */
const withoutNul = (text: string) => !text.includes('\0');

const oneLine = (maxLength: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(maxLength)
    .regex(/^[^\n\r]*$/)
    .refine(withoutNul);

export const shelterNeedSchema = z.strictObject({
  title: oneLine(SHELTER_NEED_LIMITS.title),
  detail: oneLine(SHELTER_NEED_LIMITS.detail),
});
export type ShelterNeed = z.infer<typeof shelterNeedSchema>;

/** Everything the administrator needs to check an organisation, asked at once. */
export const verificationRequestSchema = z.strictObject({
  organisationName: shelterName,
  organisationKind: z.enum(SHELTER_KINDS),
  taxId: z.string().trim().min(5).max(20).optional(),
  address,
  location: latLng,
  contactEmail: emailAddress,
  contactPhone: phoneNumber.optional(),
  website: webAddress.optional(),
  socialLinks: z.array(webAddress).max(5).optional(),
});
export type VerificationRequestInput = z.infer<typeof verificationRequestSchema>;

/** A request as whoever made it, or the administrator, reads it. */
export const verificationSchema = z.strictObject({
  id: z.uuid(),
  status: z.enum(VERIFICATION_STATUSES),
  organisationName: z.string(),
  organisationKind: z.enum(SHELTER_KINDS),
  taxId: z.string().nullable(),
  address: z.string(),
  location: latLng,
  contactEmail: z.string(),
  contactPhone: z.string().nullable(),
  website: z.string().nullable(),
  socialLinks: z.array(z.string()),
  rejectionReason: z.string().nullable(),
  revocationReason: z.string().nullable(),
  /** Once approved. */
  shelterId: z.uuid().nullable(),
  createdAt: instant,
  resolvedAt: instant.nullable(),
  /** Names what was read: it changes with anything a decision is taken from. */
  version: z.string(),
  /**
   * Present when what is asked is to change a verified shelter, named by
   * `shelterId`: how it is published today.
   */
  current: z
    .strictObject({
      name: z.string(),
      kind: z.enum(SHELTER_KINDS),
      publicEmail: z.string(),
      publicPhone: z.string().nullable(),
    })
    .optional(),
});
export type Verification = z.infer<typeof verificationSchema>;

/** A yes says what it is a yes to: the `version` the administrator was shown. */
export const approveVerificationSchema = z.strictObject({ version: z.string().max(100) });
export type ApproveVerification = z.infer<typeof approveVerificationSchema>;

/** Why something was turned down, which whoever is concerned gets to read. */
export const adminReasonSchema = z.strictObject({
  reason: z
    .string()
    .trim()
    .max(500)
    .default('')
    .refine((reason) => reason.length > 0, { params: { errorCode: 'REASON_REQUIRED' } }),
});
export type AdminReason = z.infer<typeof adminReasonSchema>;

export const reactivateShelterSchema = z.strictObject({ inviteEmail: emailAddress });
export type ReactivateShelter = z.infer<typeof reactivateShelterSchema>;

const publicProfile = {
  name: shelterName,
  kind: z.enum(SHELTER_KINDS),
  address,
  location: latLng,
  openingHours: freeText(200),
  publicPhone: phoneNumber.nullable(),
  publicEmail: emailAddress,
  description: freeText(1000),
  /** In the order the shelter wants them read. Sent whole, it replaces the list. */
  needs: z.array(shelterNeedSchema).max(SHELTER_NEED_LIMITS.items),
};

export const updateShelterSchema = z
  .strictObject({
    ...publicProfile,
    /** Where "I am interested" and the rest of the panel's mail go. */
    interestEmails: z.array(emailAddress).max(5),
    matchEmailsEnabled: z.boolean(),
  })
  .partial();
export type UpdateShelter = z.infer<typeof updateShelterSchema>;

const shelterFields = {
  id: z.uuid(),
  name: z.string(),
  kind: z.enum(SHELTER_KINDS),
  address: z.string(),
  location: latLng,
  openingHours: z.string().nullable(),
  publicPhone: z.string().nullable(),
  publicEmail: z.string(),
  description: z.string().nullable(),
  needs: z.array(z.strictObject({ title: z.string(), detail: z.string() })),
};

/** The profile as its members see it. */
export const shelterSchema = z.strictObject({
  ...shelterFields,
  status: z.enum(SHELTER_STATUSES),
  verification: z.enum(VERIFICATION_STATUSES),
  interestEmails: z.array(z.string()),
  matchEmailsEnabled: z.boolean(),
  /**
   * A new name, kind or public contact that the administration has not looked at
   * yet. Meanwhile the shelter is seen with the ones above.
   */
  pendingChange: z
    .strictObject({
      name: z.string(),
      kind: z.enum(SHELTER_KINDS),
      publicEmail: z.string(),
      publicPhone: z.string().nullable(),
      requestedAt: instant,
    })
    .optional(),
});
export type Shelter = z.infer<typeof shelterSchema>;

export const publicShelterSchema = z.strictObject({
  ...shelterFields,
  verified: z.literal(true),
});
export type PublicShelter = z.infer<typeof publicShelterSchema>;

/** A part of a name or of an address. Empty, it looks for nothing. */
const searched = z
  .string()
  .trim()
  .max(100)
  .refine(withoutNul)
  .transform((text) => text || undefined)
  .optional();

export const shelterDirectoryQuerySchema = z.strictObject({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  q: searched,
  cursor: z.string().max(200).optional(),
});
export type ShelterDirectoryQuery = z.output<typeof shelterDirectoryQuerySchema>;

const count = z.number().int().min(0);

/** A shelter in the list. What it needs is only read on its page. */
export const shelterCardSchema = publicShelterSchema.omit({ needs: true }).extend({
  distanceBand: z.enum(['LT_1', '1_3', '3_5', '5_10', 'GT_10']),
  /** One of its animals in adoption or waiting for its family, when one is public. */
  photo: photoSchema.nullable(),
  adoptionCount: count,
  waitingCount: count,
});
export type ShelterCard = z.infer<typeof shelterCardSchema>;

export const shelterPinQuerySchema = z.strictObject({ q: searched });
export type ShelterPinQuery = z.output<typeof shelterPinQuerySchema>;

/** The most shelters the map draws at once. */
export const SHELTER_PIN_LIMIT = 2000;

/** Where every shelter is, for the map of the directory. */
export const shelterPinSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  location: latLng,
});
export type ShelterPin = z.infer<typeof shelterPinSchema>;

export const publicShelterPageSchema = z.strictObject({
  shelter: publicShelterSchema,
  /** The animals it has taken in and not offered for adoption. */
  sightings: z.array(publicSightingSchema),
  animals: z.array(listedShelterAnimalSchema),
});
export type PublicShelterPage = z.infer<typeof publicShelterPageSchema>;

/**
 * A colleague, as the others see them. The address is masked: it says who they are
 * to somebody who already knows them, and nothing to anybody else.
 */
export const shelterMemberSchema = z.strictObject({
  id: z.uuid(),
  status: z.enum(MEMBER_STATUSES).exclude(['REMOVED']),
  email: z.string(),
  you: z.boolean(),
  /** When they joined, or were invited. */
  since: instant,
});
export type ShelterMember = z.infer<typeof shelterMemberSchema>;

export const inviteMemberSchema = z.strictObject({ email: emailAddress });
export type InviteMember = z.infer<typeof inviteMemberSchema>;

/** What the invited person reads before joining. */
export const memberInvitationSchema = z.strictObject({
  id: z.uuid(),
  shelterId: z.uuid(),
  shelterName: z.string(),
  invitedAt: instant,
});
export type MemberInvitation = z.infer<typeof memberInvitationSchema>;

/** Leaving as the last one freezes the shelter, so it has to be said. */
export const removeMemberSchema = z
  .strictObject({ confirmFreeze: z.boolean().optional() })
  .default({});
export type RemoveMember = z.infer<typeof removeMemberSchema>;
