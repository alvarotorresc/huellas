import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sessionEnded } from '../../api/credentials';
import { emptyLoss, loadLoss, saveLoss } from '../../drafts/loss-draft';
import { loadDraft, saveDraft } from '../../drafts/sighting-draft';
import { fakeApi } from '../../testing/fake-api';
import { keepSession, keptSession } from '../sighting/session';
import { signedIn, signOut, useSession } from './useSession';

vi.mock('next/navigation', () => import('../../testing/navigation'));

afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

/** What somebody left half written: a home, a phone and an address among it. */
function writeDrafts() {
  signedIn({ email: 'marta@example.test' });
  saveLoss({ ...emptyLoss(), phone: '+34611000000' });
  saveDraft({
    savedAt: Date.now(),
    step: 4,
    timeChoice: 'now',
    comment: '',
    phone: '+34622000000',
    email: 'me@example.test',
    colors: [],
    marks: [],
    noMarksSeen: false,
    chipNumber: '',
  });
  keepSession({ sightingId: 'id', sightingToken: 'token' });
}

describe('leaving an account', () => {
  it('should leave nothing of the person on the device when they sign out', async () => {
    fakeApi({ 'POST /api/v1/auth/logout': { status: 204 } });
    writeDrafts();
    expect([loadLoss(), loadDraft()]).not.toContain(null);

    await signOut();

    expect([loadLoss(), loadDraft(), keptSession()]).toEqual([null, null, null]);
  });

  it('should keep what was being written when the session ends on its own', () => {
    fakeApi({ 'GET /api/v1/me': { data: { id: '1', email: 'marta@example.test' } } });
    writeDrafts();
    const { result } = renderHook(() => useSession());

    act(() => sessionEnded());

    expect(result.current).toBeNull();
    expect(loadLoss()?.phone).toBe('+34611000000');
    expect(loadDraft()?.phone).toBe('+34622000000');
  });
});
