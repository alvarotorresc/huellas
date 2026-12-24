// How a shelter and a verification request are answered. Every field is listed.
import type { PublicShelter, Shelter, Verification } from '@huellas/shared';
import { versionOf } from '../common/version-of.js';
import type { ShelterChange, VerificationRequest } from '../generated/prisma/client.js';
import { toPendingChange } from './identity-changes.service.js';
import type { ShelterProfileRow, ShelterRow } from './shelter-access.js';

/** The part of a profile anybody may read. Its place is published as it is. */
function summaryOf(shelter: ShelterRow) {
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

/** A shelter in the list, without what only its page says. */
export const toShelterSummary = (shelter: ShelterRow) => ({
  ...summaryOf(shelter),
  verified: true as const,
});

export const toPublicShelter = (shelter: ShelterProfileRow): PublicShelter => ({
  ...toShelterSummary(shelter),
  needs: shelter.needs,
});

export const toShelter = (shelter: ShelterProfileRow, pending?: ShelterChange | null): Shelter => ({
  ...summaryOf(shelter),
  needs: shelter.needs,
  status: shelter.status,
  // Every shelter is born from the approval of its request.
  verification: shelter.verification!.status,
  interestEmails: shelter.interestEmails,
  matchEmailsEnabled: shelter.matchEmailsEnabled,
  ...(pending && { pendingChange: toPendingChange(pending) }),
});

/**
 * Adds what tells one reading from another: everything a decision is taken from,
 * and nothing about the decision itself.
 */
export function versioned(view: Omit<Verification, 'version'>): Verification {
  const { organisationName, organisationKind, taxId, address, location } = view;
  const { contactEmail, contactPhone, website, socialLinks } = view;
  return {
    ...view,
    version: versionOf([
      organisationName,
      organisationKind,
      taxId,
      address,
      [location.lat, location.lng],
      contactEmail,
      contactPhone,
      website,
      socialLinks,
    ]),
  };
}

export const toVerification = (request: VerificationRequest): Verification =>
  versioned({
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
