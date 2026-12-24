// What jsdom does not have, and the parts of Next that only work inside it.
import { cleanup, configure } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

vi.mock('next/font/local', () => ({ default: () => ({ variable: 'font' }) }));

// Tests of what only runs on the server ask for the Node environment.
const inBrowser = typeof window !== 'undefined';

if (inBrowser) {
  // Screens wait on pauses and retries, and every test file runs at once: a
  // second is too little on a busy machine.
  configure({ asyncUtilTimeout: 5000 });

  class ResizeObserverStub {
    constructor(private readonly callback: () => void) {}
    observe() {
      this.callback();
    }
    unobserve() {}
    disconnect() {}
  }
  globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

  // Everything is in sight, since nothing has a place.
  class IntersectionObserverStub {
    constructor(private readonly callback: (entries: { isIntersecting: boolean }[]) => void) {}
    observe() {
      this.callback([{ isIntersecting: true }]);
    }
    unobserve() {}
    disconnect() {}
  }
  globalThis.IntersectionObserver ??=
    IntersectionObserverStub as unknown as typeof IntersectionObserver;

  if (!('matchMedia' in window)) {
    const value = (media: string) => ({
      matches: false,
      media,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    });
    Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value });
  }

  // jsdom does not scroll, and says so loudly.
  window.scrollTo = () => undefined;

  // jsdom throws for a pointer it did not create itself.
  Element.prototype.setPointerCapture = () => undefined;

  if (!('showModal' in HTMLDialogElement.prototype)) {
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
      value(this: HTMLDialogElement) {
        this.open = true;
      },
    });
  }
}

afterEach(() => {
  cleanup();
  if (inBrowser) {
    delete document.documentElement.dataset.motion;
    delete document.documentElement.dataset.theme;
  }
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
