import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeApi } from '../../testing/fake-api';
import { useExplore } from './useExplore';

const LIST = 'GET /api/v1/public/explore';
const at = (lat: number) => ({ lat, lng: -6, radiusKm: 2 });
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useExplore', () => {
  it('should ask for the first list at once, and let the next ones settle', async () => {
    const calls = fakeApi({ [LIST]: { data: [] } });
    const { rerender } = renderHook(({ lat }) => useExplore(at(lat), 350), {
      initialProps: { lat: 37 },
    });

    await pass(0);
    expect(calls.of(LIST)).toHaveLength(1);

    rerender({ lat: 38 });
    await pass(349);
    expect(calls.of(LIST)).toHaveLength(1);
    await pass(1);
    expect(calls.of(LIST)).toHaveLength(2);
  });
});
