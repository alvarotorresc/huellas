import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchMe } from '../../api/account';
import { keepSecretsIn, SESSION_READ, sessionEnded } from '../../api/credentials';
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

describe('a session that the phone has not handed over', () => {
  const unread = { read: () => null, write: () => true, remove: vi.fn(), unread: () => true };

  afterEach(() => {
    keepSecretsIn({ read: () => null, write: () => true, remove: () => undefined });
  });

  it('should show as signed out as soon as it is given up', async () => {
    let unanswered = false;
    let giveUp = () => undefined as void;
    const ready = new Promise<void>((resolve) => (giveUp = resolve));
    keepSecretsIn({ ...unread, ready, unread: () => unanswered });
    fakeApi({ 'GET /api/v1/me': { status: 401, error: 'UNAUTHORIZED' } });
    signedIn({ email: 'marta@example.test' });
    const { result } = renderHook(() => useSession());
    expect(result.current).toEqual({ email: 'marta@example.test' });

    await act(async () => {
      unanswered = true;
      giveUp();
      await ready;
    });

    expect(result.current).toBeNull();
  });

  it('should show as signed in once the phone hands it over late', async () => {
    let unanswered = true;
    keepSecretsIn({ ...unread, unread: () => unanswered });
    fakeApi({ 'GET /api/v1/me': { data: { id: '1', email: 'marta@example.test' } } });
    signedIn({ email: 'marta@example.test' });
    const { result } = renderHook(() => useSession());
    // Whatever the first reading had to say has been said.
    await act(async () => Promise.resolve());
    expect(result.current).toBeNull();

    await act(async () => {
      unanswered = false;
      window.dispatchEvent(new Event(SESSION_READ));
    });

    expect(result.current).toEqual({ email: 'marta@example.test' });
  });

  it('should show as signed out without ending it', async () => {
    fakeApi({ 'GET /api/v1/me': { status: 401, error: 'UNAUTHORIZED' } });
    keepSecretsIn(unread);
    signedIn({ email: 'marta@example.test' });
    const { result } = renderHook(() => useSession());

    await expect(fetchMe()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });

    expect(result.current).toBeNull();
    expect(unread.remove).not.toHaveBeenCalled();
    // The mark stays, so that the next opening finds the person signed in.
    expect(Object.values(localStorage).join()).toContain('marta@example.test');
  });
});
