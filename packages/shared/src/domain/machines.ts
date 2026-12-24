import type {
  AlertZoneStatus,
  AnimalStatus,
  ComplaintStatus,
  MatchStatus,
  MemberStatus,
  ReportStatus,
  ShelterStatus,
  SightingStatus,
  TransferStatus,
  VerificationStatus,
} from './enums.js';

export type Actor = 'OWNER' | 'SIGHTER' | 'MEMBER' | 'ADMIN' | 'SYSTEM' | 'ADOPTER' | 'USER';

/** A change of state. `null` stands for "does not exist". */
export interface Transition<S> {
  from: S | null;
  to: S | null;
  event: string;
  actors: Actor[];
}

/** One transition for every combination of origin and destination, except staying put. */
function between<S>(
  froms: (S | null)[],
  tos: (S | null)[],
  event: string,
  actors: Actor[],
): Transition<S>[] {
  return froms.flatMap((from) =>
    tos.filter((to) => to !== from).map((to) => ({ from, to, event, actors })),
  );
}

const report: Transition<ReportStatus>[] = [
  ...between<ReportStatus>([null], ['DRAFT'], 'prepare', ['OWNER']),
  ...between<ReportStatus>(['DRAFT'], [null], 'discard', ['OWNER']),
  ...between<ReportStatus>(['DRAFT'], ['OPEN'], 'publish', ['OWNER']),
  ...between<ReportStatus>(['OPEN'], ['CLOSED'], 'close', ['OWNER', 'SYSTEM']),
  ...between<ReportStatus>(['OPEN'], ['ARCHIVED'], 'archive', ['SYSTEM']),
  ...between<ReportStatus>(['ARCHIVED'], ['OPEN'], 'reopen', ['OWNER']),
  ...between<ReportStatus>(['OPEN'], ['WITHDRAWN'], 'withdraw', ['ADMIN']),
  ...between<ReportStatus>(['WITHDRAWN'], ['OPEN'], 'restore', ['ADMIN']),
];

const sighting: Transition<SightingStatus>[] = [
  ...between<SightingStatus>([null], ['ACTIVE'], 'publish', ['SIGHTER', 'MEMBER']),
  ...between<SightingStatus>(['ACTIVE'], ['CONFIRMED'], 'confirm', ['OWNER']),
  ...between<SightingStatus>(['CONFIRMED'], ['ACTIVE'], 'revert', ['OWNER']),
  ...between<SightingStatus>(['ACTIVE', 'CONFIRMED'], ['ARCHIVED'], 'archive', ['SYSTEM']),
  ...between<SightingStatus>(['ARCHIVED'], ['ACTIVE', 'CONFIRMED'], 'return-with-report', [
    'SYSTEM',
  ]),
  ...between<SightingStatus>(['ACTIVE', 'CONFIRMED'], ['CLOSED'], 'close', [
    'SIGHTER',
    'MEMBER',
    'SYSTEM',
    'ADMIN',
  ]),
  ...between<SightingStatus>(['ACTIVE', 'CONFIRMED'], ['WITHDRAWN'], 'withdraw', ['ADMIN']),
  ...between<SightingStatus>(['WITHDRAWN'], ['ACTIVE', 'CONFIRMED'], 'restore', ['ADMIN']),
];

const undecided: MatchStatus[] = ['PENDING', 'REJECTED', 'UNSURE'];

const match: Transition<MatchStatus>[] = [
  ...between<MatchStatus>([null], ['PENDING'], 'propose', ['SYSTEM', 'SIGHTER', 'OWNER']),
  ...between<MatchStatus>([null], ['BLOCKED'], 'propose-blocked', ['OWNER']),
  ...between<MatchStatus>(undecided, undecided, 'decide', ['OWNER']),
  ...between<MatchStatus>(undecided, ['ACCEPTED'], 'accept', ['OWNER']),
  ...between<MatchStatus>(['ACCEPTED'], ['PENDING'], 'revert', ['OWNER']),
  ...between<MatchStatus>(['ACCEPTED'], ['REJECTED', 'UNSURE'], 'decide', ['OWNER']),
  ...between<MatchStatus>(undecided, ['BLOCKED'], 'block', ['SYSTEM']),
  ...between<MatchStatus>(['BLOCKED'], undecided, 'unblock', ['SYSTEM']),
  ...between<MatchStatus>([...undecided, 'ACCEPTED', 'BLOCKED'], ['CLOSED'], 'close-with-report', [
    'SYSTEM',
  ]),
];

const animal: Transition<AnimalStatus>[] = [
  ...between<AnimalStatus>([null], ['AT_HOME'], 'create', ['OWNER']),
  ...between<AnimalStatus>(['AT_HOME', 'UNRESOLVED'], [null], 'delete', ['OWNER']),
  ...between<AnimalStatus>(['AT_HOME', 'UNRESOLVED', 'ADOPTED'], ['LOST'], 'report-lost', [
    'OWNER',
  ]),
  ...between<AnimalStatus>(['LOST'], ['AT_HOME', 'UNRESOLVED'], 'end-search', ['OWNER', 'SYSTEM']),
  ...between<AnimalStatus>(['UNRESOLVED'], ['AT_HOME'], 'came-back', ['OWNER']),
  ...between<AnimalStatus>([null], ['AT_SHELTER', 'ADOPTION_AVAILABLE'], 'create-in-shelter', [
    'SYSTEM',
    'MEMBER',
  ]),
  // The owner can turn up until the animal is adopted, offered or reserved included.
  ...between<AnimalStatus>(
    ['AT_SHELTER', 'ADOPTION_AVAILABLE', 'ADOPTION_RESERVED'],
    ['AT_HOME'],
    'return',
    ['MEMBER'],
  ),
  ...between<AnimalStatus>(['AT_SHELTER'], ['ADOPTION_AVAILABLE'], 'offer', ['MEMBER']),
  ...between<AnimalStatus>(
    ['AT_SHELTER', 'ADOPTION_AVAILABLE', 'ADOPTION_RESERVED'],
    ['RECLAIMED'],
    'reclaim',
    ['SYSTEM'],
  ),
  // Only when the confirmation that closed the profile is undone.
  ...between<AnimalStatus>(
    ['RECLAIMED'],
    ['AT_SHELTER', 'ADOPTION_AVAILABLE', 'ADOPTION_RESERVED'],
    'undo-reclaim',
    ['SYSTEM'],
  ),
  ...between<AnimalStatus>(['ADOPTION_AVAILABLE'], ['ADOPTION_RESERVED'], 'reserve', ['MEMBER']),
  ...between<AnimalStatus>(['ADOPTION_RESERVED'], ['ADOPTION_AVAILABLE'], 'unreserve', ['MEMBER']),
  ...between<AnimalStatus>(['ADOPTION_RESERVED'], ['ADOPTED'], 'adopt', ['MEMBER']),
  ...between<AnimalStatus>(['ADOPTED'], ['AT_HOME'], 'hand-over', ['ADOPTER']),
];

const transfer: Transition<TransferStatus>[] = [
  ...between<TransferStatus>([null], ['REQUESTED'], 'request', ['SIGHTER', 'MEMBER']),
  ...between<TransferStatus>([null], ['ACCEPTED'], 'hand-over', ['MEMBER']),
  ...between<TransferStatus>(['REQUESTED'], ['ACCEPTED'], 'accept', ['MEMBER', 'ADOPTER']),
  ...between<TransferStatus>(['REQUESTED'], ['REJECTED'], 'reject', ['MEMBER', 'ADOPTER']),
  // Only transfers of a sighting expire; whoever applies it checks the kind.
  ...between<TransferStatus>(['REQUESTED'], ['EXPIRED'], 'expire', ['SYSTEM']),
];

const verification: Transition<VerificationStatus>[] = [
  ...between<VerificationStatus>([null], ['REQUESTED'], 'request', ['USER']),
  ...between<VerificationStatus>(['REQUESTED'], ['APPROVED'], 'approve', ['ADMIN']),
  ...between<VerificationStatus>(['REQUESTED'], ['REJECTED'], 'reject', ['ADMIN']),
  ...between<VerificationStatus>(['APPROVED'], ['REVOKED'], 'revoke', ['ADMIN']),
  ...between<VerificationStatus>(['REJECTED'], ['REQUESTED'], 'resubmit', ['USER']),
];

const member: Transition<MemberStatus>[] = [
  ...between<MemberStatus>([null], ['INVITED'], 'invite', ['MEMBER', 'ADMIN']),
  ...between<MemberStatus>(['INVITED'], ['ACTIVE'], 'join', ['USER']),
  ...between<MemberStatus>(['ACTIVE'], ['REMOVED'], 'leave', ['MEMBER']),
];

const shelter: Transition<ShelterStatus>[] = [
  ...between<ShelterStatus>(['ACTIVE'], ['FROZEN'], 'freeze', ['SYSTEM']),
  ...between<ShelterStatus>(['FROZEN'], ['ACTIVE'], 'reactivate', ['ADMIN']),
];

const zone: Transition<AlertZoneStatus>[] = [
  ...between<AlertZoneStatus>([null], ['ACTIVE'], 'create', ['OWNER']),
  ...between<AlertZoneStatus>(['ACTIVE'], ['MUTED'], 'mute', ['OWNER']),
  ...between<AlertZoneStatus>(['MUTED'], ['ACTIVE'], 'unmute', ['OWNER']),
  ...between<AlertZoneStatus>(['ACTIVE', 'MUTED'], [null], 'delete', ['OWNER', 'SYSTEM']),
];

const complaint: Transition<ComplaintStatus>[] = [
  ...between<ComplaintStatus>([null], ['PENDING'], 'file', ['USER', 'SYSTEM']),
  ...between<ComplaintStatus>(['PENDING'], ['IN_REVIEW'], 'claim', ['ADMIN']),
  ...between<ComplaintStatus>(['IN_REVIEW'], ['RESOLVED_REMOVED'], 'remove', ['ADMIN']),
  ...between<ComplaintStatus>(['IN_REVIEW'], ['RESOLVED_DISMISSED'], 'dismiss', ['ADMIN']),
];

/** Every allowed change of state. What is not listed here is rejected. */
export const machines = {
  animal,
  report,
  sighting,
  match,
  transfer,
  verification,
  member,
  shelter,
  zone,
  complaint,
};

export function canTransition<S>(
  machine: Transition<S>[],
  from: S | null,
  to: S | null,
  actor: Actor,
): boolean {
  return machine.some(
    (transition) =>
      transition.from === from && transition.to === to && transition.actors.includes(actor),
  );
}
