import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LONGEST_WAIT_MS, PAINT_MS, PHOTO_WAIT_MS, useListFirst } from './useListFirst';

/** The list on the screen, with photos that are decoded when the test says. */
function listOf(count: number) {
  const list = document.createElement('div');
  const decoded = Array.from({ length: count }, () => {
    const item = list.appendChild(document.createElement('li'));
    const photo = item.appendChild(document.createElement('img'));
    const { promise, resolve, reject } = Promise.withResolvers<void>();
    photo.decode = () => promise;
    return { done: resolve, broken: () => reject(new Error('broken')) };
  });
  return { list, decoded };
}

function watch(list: HTMLDivElement) {
  const screenRef = { current: list };
  return renderHook(({ answered }) => useListFirst({ screenRef, answered, inSight: 2 }), {
    initialProps: { answered: false },
  });
}

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useListFirst', () => {
  it('should wait for the photos in sight, and only for those', async () => {
    const { list, decoded } = listOf(3);
    const { result, rerender } = watch(list);
    rerender({ answered: true });

    decoded[0]!.done();
    await pass(PAINT_MS);
    expect(result.current).toBe(false);

    decoded[1]!.broken();
    await pass(PAINT_MS - 1);
    expect(result.current).toBe(false);
    await pass(1);
    expect(result.current).toBe(true);
  });

  it('should not wait long for a photo that does not come', async () => {
    const { list } = listOf(2);
    const { result, rerender } = watch(list);
    rerender({ answered: true });

    await pass(PHOTO_WAIT_MS + PAINT_MS);

    expect(result.current).toBe(true);
  });

  it('should not wait for ever for a list that does not come', async () => {
    const { result } = watch(listOf(0).list);

    await pass(LONGEST_WAIT_MS - 1);
    expect(result.current).toBe(false);
    await pass(1);
    expect(result.current).toBe(true);
  });

  it('should leave nothing behind when the screen is left', async () => {
    const { list, decoded } = listOf(1);
    const { rerender, unmount } = watch(list);
    rerender({ answered: true });

    unmount();
    decoded[0]!.done();
    await pass(PAINT_MS);

    expect(vi.getTimerCount()).toBe(0);
  });
});
