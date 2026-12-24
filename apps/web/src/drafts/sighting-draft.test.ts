import { createSightingSchema } from '@levy/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { writeStored } from '../api/storage';
import { chipOf, contactProblem, emailOf, momentOf, payloadOf, phoneOf } from './payload';
import {
  clearDraft,
  DRAFT_HOURS,
  emptyDraft,
  isStarted,
  loadDraft,
  saveDraft,
} from './sighting-draft';
import type { SightingDraft } from './sighting-draft';

afterEach(() => localStorage.clear());

const complete: SightingDraft = {
  ...emptyDraft(),
  species: 'DOG',
  inCustody: false,
  location: { lat: 37.38, lng: -6, source: 'DEVICE' },
  occurredAt: '2026-12-23T10:00:00.000Z',
};

describe('the draft', () => {
  it('should survive closing the page', () => {
    expect(saveDraft(complete)).toBe('all');
    expect(loadDraft()).toMatchObject({ species: 'DOG', step: 1 });
    clearDraft();
    expect(loadDraft()).toBeNull();
  });

  it('should be forgotten after a day', () => {
    saveDraft(complete);
    const later = Date.now() + (DRAFT_HOURS + 1) * 3_600_000;

    expect(loadDraft(later)).toBeNull();
    expect(loadDraft()).toBeNull();
  });

  it('should be forgotten when it cannot be read', () => {
    writeStored('sighting-draft', '{"step":9');

    expect(loadDraft()).toBeNull();
  });

  it('should keep the answers when the photo does not fit', () => {
    const write = Storage.prototype.setItem.bind(localStorage);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
      if (value.includes('data:')) throw new Error('quota');
      write(key, value);
    });
    const photo = { dataUrl: 'data:x', focal: { x: 0.5, y: 0.5 }, sensitive: false };

    expect(saveDraft({ ...complete, photo })).toBe('without-photo');
    expect(loadDraft()?.species).toBe('DOG');
    expect(loadDraft()?.photo).toBeUndefined();
  });

  it('should say when nothing can be kept', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });

    expect(saveDraft(complete)).toBe('nothing');
  });

  it('should not count an untouched draft as started', () => {
    expect(isStarted(emptyDraft())).toBe(false);
    expect(isStarted({ ...emptyDraft(), species: 'CAT' })).toBe(true);
    // From a page the species is already known, and pressing nothing is no answer.
    expect(isStarted({ ...emptyDraft('L-7K2QX'), species: 'CAT' })).toBe(false);
    expect(isStarted({ ...emptyDraft('L-7K2QX'), species: 'CAT', step: 2 })).toBe(true);
  });
});

describe('contact details', () => {
  it.each([
    ['600 000 000', '+34600000000'],
    ['+34 600-000-000', '+34600000000'],
    ['0044 20 7946 0958', '+442079460958'],
    ['123', undefined],
    ['600 000 0000 0000 0000', undefined],
  ])('should read the phone %s', (input, phone) => {
    expect(phoneOf(input)).toBe(phone);
  });

  it('should read an email and a chip number', () => {
    expect(emailOf(' a@b.es ')).toBe('a@b.es');
    expect(emailOf('a@b')).toBeUndefined();
    expect(chipOf('941 000 000 000 001')).toBe('941000000000001');
    expect(chipOf('12')).toBeUndefined();
  });

  it('should ask for one only when the animal is held', () => {
    expect(contactProblem(complete)).toBeNull();
    expect(contactProblem({ ...complete, inCustody: true })).toBe('required');
    expect(contactProblem({ ...complete, phone: 'abc' })).toBe('phone');
    expect(contactProblem({ ...complete, email: 'abc' })).toBe('email');
  });
});

describe('payloadOf', () => {
  it('should make what the API accepts', () => {
    const data = payloadOf(complete);

    expect(createSightingSchema.parse(data)).toMatchObject({
      species: 'DOG',
      inCustody: false,
      comment: null,
    });
    expect(data).not.toHaveProperty('contact');
    expect(data).not.toHaveProperty('currentLocation');
  });

  it('should carry everything that was answered', () => {
    const data = payloadOf({
      ...complete,
      fromReportCode: 'L-7K2QX',
      inCustody: true,
      currentLocation: 'VET',
      phone: '600000000',
      email: 'a@b.es',
      comment: ' Hacia el río ',
      collar: 'YES',
      collarColor: 'BLACK',
      chipNumber: '941000000000001',
      photo: { dataUrl: 'data:x', focal: { x: 0.2, y: 0.8 }, sensitive: true },
    });

    expect(createSightingSchema.parse(data)).toMatchObject({
      contact: { phone: '+34600000000', email: 'a@b.es' },
      comment: 'Hacia el río',
      collarColor: 'BLACK',
      chipNumber: '941000000000001',
      sensitive: true,
      fromReportCode: 'L-7K2QX',
    });
  });

  it('should drop the colour of a collar that is not there', () => {
    expect(payloadOf({ ...complete, collar: 'NO', collarColor: 'BLACK' })?.collarColor).toBeNull();
  });

  it.each([
    ['the species', { species: undefined }],
    ['the answer about custody', { inCustody: undefined }],
    ['the place', { location: undefined }],
    ['the moment', { occurredAt: undefined }],
    ['where a held animal is', { inCustody: true, phone: '600000000' }],
    ['a contact when held', { inCustody: true, currentLocation: 'HOME' as const }],
    ['a comment without contacts', { comment: 'llámame al 600 000 000' }],
  ])('should wait for %s', (_name, missing) => {
    expect(payloadOf({ ...complete, ...missing })).toBeNull();
  });

  it('should fix the moment a choice stood for', () => {
    const now = Date.parse('2026-12-23T12:00:00.000Z');

    expect(momentOf('now', now)).toBe('2026-12-23T12:00:00.000Z');
    expect(momentOf('tenMinutes', now)).toBe('2026-12-23T11:50:00.000Z');
    expect(momentOf('hour', now)).toBe('2026-12-23T11:00:00.000Z');
  });
});
