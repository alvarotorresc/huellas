import * as shared from '@huellas/shared';
import { describe, expect, it } from 'vitest';
import * as database from '../src/generated/prisma/enums.js';

// The web application cannot import the database client, so the shared package
// repeats its enums. This keeps both equal.
const mirrors: Record<keyof typeof database, readonly string[]> = {
  ActorKind: shared.ACTOR_KINDS,
  AlertZoneStatus: shared.ALERT_ZONE_STATUSES,
  AnimalStatus: shared.ANIMAL_STATUSES,
  AuthChallengeKind: shared.AUTH_CHALLENGE_KINDS,
  CloseReason: shared.CLOSE_REASONS,
  CoatLength: shared.COAT_LENGTHS,
  CollarColor: shared.COLLAR_COLORS,
  CollarStatus: shared.COLLAR_STATUSES,
  Color: shared.COLORS,
  ComplaintOrigin: shared.COMPLAINT_ORIGINS,
  ComplaintReason: shared.COMPLAINT_REASONS,
  ComplaintStatus: shared.COMPLAINT_STATUSES,
  ContactRequestStatus: shared.CONTACT_REQUEST_STATUSES,
  CurrentLocation: shared.CURRENT_LOCATIONS,
  DevicePlatform: shared.DEVICE_PLATFORMS,
  DeviceStatus: shared.DEVICE_STATUSES,
  EntityType: shared.ENTITY_TYPES,
  InterestStatus: shared.INTEREST_STATUSES,
  LocationSource: shared.LOCATION_SOURCES,
  Mark: shared.MARKS,
  MatchOrigin: shared.MATCH_ORIGINS,
  MatchStatus: shared.MATCH_STATUSES,
  MemberStatus: shared.MEMBER_STATUSES,
  NotificationChannel: shared.NOTIFICATION_CHANNELS,
  NotificationKey: shared.NOTIFICATION_KEYS,
  NotificationStatus: shared.NOTIFICATION_STATUSES,
  PushChannel: shared.PUSH_CHANNELS,
  ReportStatus: shared.REPORT_STATUSES,
  RevealViewer: shared.REVEAL_VIEWERS,
  Sex: shared.SEXES,
  ShelterClaimStatus: shared.SHELTER_CLAIM_STATES,
  ShelterKind: shared.SHELTER_KINDS,
  ShelterStatus: shared.SHELTER_STATUSES,
  SightingCloseCause: shared.SIGHTING_CLOSE_CAUSES,
  SightingStatus: shared.SIGHTING_STATUSES,
  Size: shared.SIZES,
  Species: shared.SPECIES,
  SuspensionScope: shared.SUSPENSION_SCOPES,
  SuspensionStatus: shared.SUSPENSION_STATUSES,
  TransferKind: shared.TRANSFER_KINDS,
  TransferStatus: shared.TRANSFER_STATUSES,
  UserStatus: shared.USER_STATUSES,
  VerificationStatus: shared.VERIFICATION_STATUSES,
};

describe('enums', () => {
  it.each(Object.entries(database))(
    'should list the same values of %s in the shared package',
    (name, values) => {
      expect([...mirrors[name as keyof typeof database]]).toEqual(Object.values(values));
    },
  );

  it('should cover every enum of the database', () => {
    expect(Object.keys(mirrors).sort()).toEqual(Object.keys(database).sort());
  });
});
