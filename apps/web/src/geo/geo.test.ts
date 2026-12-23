import { renderHook, act } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { writeStored } from '../api/storage';
import { withGeolocation } from '../testing/browser';
import { currentPosition } from './location';
import { forgetArea, rememberArea, rememberedArea } from './remembered';
import { useArea } from './useArea';

afterEach(() => localStorage.clear());

describe('currentPosition', () => {
  it('should answer the point of the device', async () => {
    withGeolocation({ lat: 37, lng: -6 });

    await expect(currentPosition()).resolves.toEqual({ lat: 37, lng: -6 });
  });

  it.each([
    ['denied', 'denied'],
    ['timeout', 'unavailable'],
  ] as const)('should say why it failed: %s', async (answer, problem) => {
    withGeolocation(answer);

    await expect(currentPosition()).rejects.toMatchObject({ problem });
  });

  it('should cope with a device without location', async () => {
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: undefined });

    await expect(currentPosition()).rejects.toMatchObject({ problem: 'unavailable' });
  });
});

describe('the remembered area', () => {
  it('should keep it rounded to about a kilometre', () => {
    rememberArea({ lat: 37.383912, lng: -6.002541, label: 'Triana' });

    expect(rememberedArea()).toEqual({ lat: 37.38, lng: -6, label: 'Triana' });
    forgetArea();
    expect(rememberedArea()).toBeNull();
  });

  it('should ignore what it cannot read', () => {
    writeStored('area', 'nonsense');

    expect(rememberedArea()).toBeNull();
  });

  it('should tell whoever shows it', () => {
    const { result } = renderHook(() => useArea());
    expect(result.current).toBeNull();

    act(() => rememberArea({ lat: 1, lng: 2 }));
    expect(result.current).toEqual({ lat: 1, lng: 2 });
  });
});
