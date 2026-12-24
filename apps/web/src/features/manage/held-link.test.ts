// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hideFragment, readFragment, releaseFragment } from './held-link';

afterEach(() => {
  releaseFragment();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('the token of the link of an email', () => {
  it('is read without touching the address, so that rendering changes nothing', () => {
    window.history.replaceState(null, '', '/e#s.token');
    const replaced = vi.spyOn(window.history, 'replaceState');

    expect(readFragment()).toBe('s.token');
    expect(replaced).not.toHaveBeenCalled();
  });

  it('leaves the address bar once hidden and is still held for a reload', () => {
    window.history.replaceState(null, '', '/e#s.token');
    readFragment();
    hideFragment();

    expect(window.location.hash).toBe('');
    expect(readFragment()).toBe('s.token');
  });
});
