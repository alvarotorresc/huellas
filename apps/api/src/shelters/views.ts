// How a shelter and a verification request are answered. Every field is listed.
import type { PublicShelter, Shelter, Verification } from '@huellas/shared';
import type { ShelterChange, VerificationRequest } from '../generated/prisma/client.js';
import { toPendingChange } from './identity-changes.service.js';
import type { ShelterRow } from './shelter-access.js';

/** The part of a profile anybody may read. Its place is published as it is. */
function profileOf(shelter: ShelterRow) {
  return {
    id: shelter.id,
    name: shelter.name,
    kind: shelter.kind,
    address: shelter.address,
    location: { lat: shelter.lat, lng: shelter.lng },
    openingHours: shelter.openingHours,
    publicPhone: shelter.publicPhone,
    publicEmail: shelter.publicEmail,
    description: shelter.description,
  };
}

export const toPublicShelter = (shelter: ShelterRow): PublicShelter => ({
  ...profileOf(shelter),
  verified: true,
});

export const toShelter = (shelter: ShelterRow, pending?: ShelterChange | null): Shelter => ({
  ...profileOf(shelter),
  status: shelter.status,
  // Every shelter is born from the approval of its request.
  verification: shelter.verification!.status,
  interestEmails: shelter.interestEmails,
  matchEmailsEnabled: shelter.matchEmailsEnabled,
  ...(pending && { pendingChange: toPendingChange(pending) }),
});

export const toVerification = (request: VerificationRequest): Verification => ({
  id: request.id,
  status: request.status,
  organisationName: request.organisationName,
  organisationKind: request.organisationKind,
  taxId: request.taxId,
  address: request.address,
  location: { lat: request.lat, lng: request.lng },
  contactEmail: request.contactEmail,
  contactPhone: request.contactPhone,
  website: request.website,
  socialLinks: request.socialLinks,
  rejectionReason: request.rejectionReason,
  revocationReason: request.revocationReason,
  shelterId: request.shelterId,
  createdAt: request.createdAt.toISOString(),
  resolvedAt: request.resolvedAt?.toISOString() ?? null,
});
