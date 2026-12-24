// What the panel of a shelter reads. The fake API passes each answer through the
// shared schemas, so a wrong shape fails the test that uses it.
import type {
  Interest,
  Shelter,
  ShelterAnimal,
  ShelterMember,
  ShelterSighting,
  ShelterTransfer,
  Verification,
} from '@huellas/shared';
import { openReport, photo, publicSighting } from './fixtures';
import { me as account } from './fixtures';

export const shelterId = '01890000-0000-7000-8000-000000000081';
export const me = {
  ...account,
  id: '01890000-0000-7000-8000-000000000003',
  email: 'prote@example.test',
  shelters: [
    {
      id: shelterId,
      name: 'Protectora de muestra',
      status: 'ACTIVE' as const,
      verification: 'APPROVED' as const,
    },
  ],
};

export const shelter: Shelter = {
  id: shelterId,
  name: 'Protectora de muestra',
  kind: 'RESCUE',
  address: 'Calle de Muestra, Sevilla',
  location: { lat: 37.39, lng: -6.01 },
  openingHours: null,
  publicPhone: '+34600000000',
  publicEmail: 'hola@example.test',
  description: null,
  needs: [],
  status: 'ACTIVE',
  verification: 'APPROVED',
  interestEmails: [],
  matchEmailsEnabled: true,
};

export const intake: ShelterSighting = {
  ...publicSighting,
  id: '01890000-0000-7000-8000-000000000091',
  inCustody: true,
  shelter: { id: shelterId, name: shelter.name },
  publishedAt: '2026-12-22T10:00:00.000Z',
  animal: null,
  chipLast4: null,
  matches: [],
};

export const matched: ShelterSighting = {
  ...intake,
  id: '01890000-0000-7000-8000-000000000092',
  chipLast4: '1234',
  matches: [
    {
      report: openReport,
      score: 82,
      explanation: {
        minimal: false,
        matched: ['COLORS'],
        partial: [],
        mismatched: [],
        distanceBand: 'LT_1',
        timeBand: '1_3_DAYS',
      },
      confirmed: false,
    },
  ],
};

export const transfer: ShelterTransfer = {
  id: '01890000-0000-7000-8000-0000000000a1',
  status: 'REQUESTED',
  createdAt: '2026-12-22T11:00:00.000Z',
  resolvedAt: null,
  handedOverByNote: null,
  sighting: { ...publicSighting, inCustody: true },
  confirmedBy: [{ reportCode: 'L-7K2QX', reportName: 'Toby' }],
  version: 'as-read',
};

export const luna: ShelterAnimal = {
  id: '01890000-0000-7000-8000-0000000000b1',
  code: 'L-22222',
  status: 'ADOPTION_AVAILABLE',
  name: 'Luna',
  species: 'DOG',
  colors: ['TAN'],
  breedKey: 'mixed',
  size: 'MEDIUM',
  sex: 'FEMALE',
  coatLength: null,
  collar: null,
  collarColor: null,
  marks: [],
  marksNote: null,
  chipNumber: null,
  approxAgeMonths: 36,
  neutered: true,
  temperament: null,
  adoptionRequirements: null,
  photos: [photo],
};

export const interest: Interest = {
  id: '01890000-0000-7000-8000-0000000000c1',
  name: 'Carmen',
  email: 'carmen@example.test',
  phone: '+34600000001',
  message: 'Tengo patio.',
  createdAt: '2026-12-22T12:00:00.000Z',
};

export const member: ShelterMember = {
  id: '01890000-0000-7000-8000-0000000000d1',
  status: 'ACTIVE',
  email: 'pr***@example.test',
  you: true,
  since: '2026-12-01T09:00:00.000Z',
};

export const verification: Verification = {
  id: '01890000-0000-7000-8000-0000000000e1',
  status: 'REQUESTED',
  organisationName: 'Refugio de prueba',
  organisationKind: 'SANCTUARY',
  taxId: null,
  address: 'Camino de prueba, Sevilla',
  location: { lat: 37.39, lng: -6.01 },
  contactEmail: 'refugio@example.test',
  contactPhone: null,
  website: null,
  socialLinks: [],
  rejectionReason: null,
  revocationReason: null,
  shelterId: null,
  createdAt: '2026-12-22T09:00:00.000Z',
  resolvedAt: null,
  version: 'as-read',
};
