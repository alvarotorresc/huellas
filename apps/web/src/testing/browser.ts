// The parts of a phone that jsdom does not have.
import { webcrypto } from 'node:crypto';
import { vi } from 'vitest';

export function withGeolocation(answer: { lat: number; lng: number } | 'denied' | 'timeout') {
  const getCurrentPosition = vi.fn((ok: PositionCallback, fail: PositionErrorCallback) => {
    if (typeof answer === 'string') {
      const code = answer === 'denied' ? 1 : 3;
      fail({ code, PERMISSION_DENIED: 1 } as GeolocationPositionError);
    } else {
      ok({ coords: { latitude: answer.lat, longitude: answer.lng } } as GeolocationPosition);
    }
  });
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: { getCurrentPosition },
  });
  return getCurrentPosition;
}

/** The window of a phone: no query about a wide screen matches. */
export function withPhoneScreen(): void {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

export function setOnline(online: boolean): void {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: online });
  window.dispatchEvent(new Event(online ? 'online' : 'offline'));
}

/** A decoder and a canvas that answer with bytes of a chosen size for each quality. */
export function withPictures(options: { webp?: boolean; sizes?: number[] } = {}) {
  const { webp = true, sizes = [1000] } = options;
  const encoded: { type: string; quality: number }[] = [];
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn((file: Blob) =>
      file.type === 'text/plain'
        ? Promise.reject(new Error('not a picture'))
        : Promise.resolve({ width: 4000, height: 3000, close: vi.fn() }),
    ),
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    fillRect: vi.fn(),
    drawImage: vi.fn(),
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done, type, quality) => {
    const written = webp || type !== 'image/webp' ? type! : 'image/png';
    const size = sizes[Math.min(encoded.length, sizes.length - 1)]!;
    encoded.push({ type: written, quality: quality as number });
    done(new Blob([new Uint8Array(size)], { type: written }));
  });
  return encoded;
}

/** A phone that takes its time with a photo, until it is told to finish. */
export function withSlowPictures(): () => void {
  withPictures();
  let finish = () => {};
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ width: 4000, height: 3000, close: vi.fn() });
        }),
    ),
  );
  return () => finish();
}

/** jsdom has random numbers but no hashing. */
export function withCrypto(): void {
  vi.stubGlobal('crypto', webcrypto);
}
