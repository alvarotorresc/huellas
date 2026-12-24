// Data as the API answers it. The fixtures test checks each one against its schema.
import type {
  AnimalDto,
  AuthorSighting,
  CreatedSighting,
  ExploreCard,
  Me,
  OpenPublicLostReport,
  OwnerLostReport,
  OwnerMatch,
  PhotoDto,
  PublicSighting,
} from '@huellas/shared';

export const photo: PhotoDto = {
  id: '01890000-0000-7000-8000-000000000001',
  urls: {
    thumb: '/api/v1/media/1/thumb',
    medium: '/api/v1/media/1/medium',
    full: '/api/v1/media/1/original',
  },
  width: 800,
  height: 600,
  focal: { x: 0.5, y: 0.25 },
  sensitive: false,
};

export const zone = { lat: 37.3845, lng: -6.003, radiusMeters: 500 } as const;

const traits = {
  colors: ['BROWN', 'WHITE'],
  breedKey: 'mixed',
  size: 'MEDIUM',
  sex: 'MALE',
  coatLength: 'SHORT',
  collar: 'YES',
  collarColor: 'OTHER',
  marks: ['LIMPS'],
  marksNote: 'Cojea de la pata trasera izquierda.',
} satisfies Partial<OpenPublicLostReport>;

export const openReport: OpenPublicLostReport = {
  code: 'H-7K2QX',
  state: 'OPEN',
  name: 'Toby',
  species: 'DOG',
  ...traits,
  chipLast4: '0001',
  photos: [photo],
  location: zone,
  areaLabel: 'Triana',
  lostAt: '2026-12-21T17:30:00.000Z',
  publishedOn: '2026-12-21',
  hasPhone: true,
};

export const lostCard: ExploreCard = {
  type: 'LOST',
  code: 'H-7K2QX',
  name: 'Toby',
  species: 'DOG',
  colors: ['BROWN', 'WHITE'],
  breedKey: 'mixed',
  size: 'MEDIUM',
  photo,
  location: zone,
  areaLabel: 'Triana',
  occurredAt: '2026-12-21T17:30:00.000Z',
  publishedOn: '2026-12-21',
  distanceBand: 'LT_1',
};

export const sightingId = '01890000-0000-7000-8000-000000000043';

export const seenCard: ExploreCard = {
  type: 'SEEN',
  sightingId,
  species: 'CAT',
  colors: [],
  breedKey: null,
  size: null,
  photo: null,
  location: zone,
  areaLabel: null,
  occurredAt: '2026-12-22T10:00:00.000Z',
  publishedOn: '2026-12-22',
  distanceBand: '1_3',
};

export const publicSighting: PublicSighting = {
  id: sightingId,
  status: 'ACTIVE',
  inCustody: false,
  species: 'DOG',
  ...traits,
  noMarksSeen: false,
  comment: 'Iba hacia el puente.',
  chipLast4: null,
  occurredAt: '2026-12-22T10:00:00.000Z',
  publishedOn: '2026-12-22',
  photo,
  location: zone,
  areaLabel: 'Triana',
  shelter: null,
  adoptedVia: null,
};

export const ownSighting: AuthorSighting = {
  ...publicSighting,
  exactLocation: { lat: 37.3836, lng: -6.0021 },
  locationSource: 'DEVICE',
  currentLocation: null,
  chipNumber: null,
  contact: { email: 'finder@example.test' },
  editableFields: [
    'inCustody',
    'currentLocation',
    'contact',
    'comment',
    'colors',
    'breedKey',
    'size',
    'sex',
    'coatLength',
    'collar',
    'collarColor',
    'marks',
    'marksNote',
    'noMarksSeen',
    'photo',
  ],
  publishedAt: '2026-12-22T10:01:00.000Z',
  expiresOn: '2027-01-06',
  links: [],
};

export const explanation = {
  minimal: false,
  matched: ['SIZE' as const],
  partial: [],
  mismatched: [],
  distanceBand: 'LT_1' as const,
  timeBand: '1_3_DAYS' as const,
};

export const created = (changes: Partial<CreatedSighting> = {}): CreatedSighting => ({
  sighting: ownSighting,
  sightingToken: 'session-token',
  candidates: [],
  bornLinked: false,
  ...changes,
});

export const me: Me = {
  id: '01890000-0000-7000-8000-000000000002',
  email: 'marta@example.test',
  locale: 'es',
  countryCode: 'ES',
  emailOptIn: true,
  quietHours: null,
  zoneAlertDailyCap: 3,
  preferences: { reportUpdates: true, reportReminders: true, quietDigest: true },
  isAdmin: false,
  shelters: [],
};

export const animal: AnimalDto = {
  id: '01890000-0000-7000-8000-000000000021',
  code: 'H-3QW7K',
  status: 'AT_HOME',
  species: 'DOG',
  name: 'Toby',
  ...traits,
  chipNumber: '941000000000001',
  photos: [],
  reports: [],
};

export const reportId = '01890000-0000-7000-8000-000000000031';

export const ownerReport: OwnerLostReport = {
  id: reportId,
  animalId: animal.id,
  code: 'H-7K2QX',
  status: 'OPEN',
  name: 'Toby',
  species: 'DOG',
  ...traits,
  chipNumber: '941000000000001',
  photos: [photo],
  lostAt: '2026-12-21T17:30:00.000Z',
  areaLabel: 'Triana',
  location: zone,
  exactLocation: { lat: 37.3836, lng: -6.0021 },
  locationSource: 'DEVICE',
  hasPhone: false,
  publishedAt: '2026-12-21T18:00:00.000Z',
  publishedOn: '2026-12-21',
  closedAt: null,
  closeReason: null,
  archivedAt: null,
  reminderCount: 0,
  matchCounts: { pending: 1, accepted: 0, unsure: 0 },
};

export const matchId = '01890000-0000-7000-8000-000000000051';

export const ownerMatch: OwnerMatch = {
  id: matchId,
  origin: 'SUGGESTED',
  status: 'PENDING',
  score: 85,
  explanation,
  chip: null,
  fit: { outOfTime: false, outOfRange: false },
  createdAt: '2026-12-22T10:05:00.000Z',
  sighting: publicSighting,
  blockedByAnotherReport: false,
};
