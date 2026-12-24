'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react';
import styles from './BottomSheet.module.css';

export type SheetSnap = 'peek' | 'half' | 'full';

const ORDER: SheetSnap[] = ['peek', 'half', 'full'];

/** What stays in sight at each height, measured from the bottom. */
const PEEK_PX = 96;
const FULL_GAP_PX = 92;
const HALF_RATIO = 0.55;

/** How far a flick carries the sheet, in seconds of its speed. */
const PROJECTION_S = 0.1;
const DRAG_PX = 4;

export function sheetOffsets(height: number): Record<SheetSnap, number> {
  return { full: FULL_GAP_PX, half: height * HALF_RATIO, peek: height - PEEK_PX };
}

/** The snap point a release is heading to, given where it is and its speed. */
export function nearestSnap(offset: number, speed: number, height: number): SheetSnap {
  const offsets = sheetOffsets(height);
  const projected = offset + speed * PROJECTION_S;
  return ORDER.reduce((best, snap) =>
    Math.abs(offsets[snap] - projected) < Math.abs(offsets[best] - projected) ? snap : best,
  );
}

interface Props {
  title: string;
  snap: SheetSnap;
  onSnapChange: (snap: SheetSnap) => void;
  /** Height in pixels that the sheet covers, to keep the map's credit above it. */
  onCoverChange?: (pixels: number) => void;
  children: ReactNode;
}

/**
 * A list over the map. It follows the finger and settles on one of three
 * heights; a tap or the arrow keys on its handle do the same.
 */
export function BottomSheet({ title, snap, onSnapChange, onCoverChange, children }: Props) {
  const t = useTranslations('sheet');
  const sheetRef = useRef<HTMLElement>(null);
  const [height, setHeight] = useState(0);
  const dragRef = useRef<{
    start: number;
    from: number;
    offset: number;
    moved: boolean;
    samples: [time: number, y: number][];
  } | null>(null);
  const draggedRef = useRef(false);

  useEffect(() => {
    const parent = sheetRef.current?.parentElement;
    if (!parent) return;
    const measure = () => setHeight(parent.clientHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(parent);
    return () => observer.disconnect();
  }, []);

  const place = useCallback((offset: number) => {
    if (sheetRef.current) sheetRef.current.style.transform = `translateY(${offset}px)`;
  }, []);

  useEffect(() => {
    if (!height) return;
    const offset = sheetOffsets(height)[snap];
    place(offset);
    onCoverChange?.(height - offset);
  }, [height, snap, place, onCoverChange]);

  const down = (event: PointerEvent) => {
    if (!sheetRef.current || !height) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    // Take over from wherever it is, even halfway through settling.
    const transform = getComputedStyle(sheetRef.current).transform;
    const from = transform.startsWith('matrix')
      ? Number(transform.slice(transform.indexOf('(') + 1, -1).split(',')[5])
      : sheetOffsets(height)[snap];
    sheetRef.current.dataset.dragging = '';
    place(from);
    dragRef.current = {
      start: event.clientY,
      from,
      offset: from,
      moved: false,
      samples: [[event.timeStamp, event.clientY]],
    };
  };

  const move = (event: PointerEvent) => {
    const state = dragRef.current;
    if (!state) return;
    const delta = event.clientY - state.start;
    if (Math.abs(delta) > DRAG_PX) state.moved = true;
    const { full, peek } = sheetOffsets(height);
    let offset = state.from + delta;
    // Past the ends it gives, but less and less.
    if (offset < full) offset = full - (full - offset) * 0.3;
    if (offset > peek) offset = peek + (offset - peek) * 0.3;
    state.offset = offset;
    state.samples = [...state.samples.slice(-4), [event.timeStamp, event.clientY]];
    place(offset);
  };

  const up = () => {
    const state = dragRef.current;
    if (!state || !sheetRef.current) return;
    dragRef.current = null;
    delete sheetRef.current.dataset.dragging;
    draggedRef.current = state.moved;
    if (!state.moved) return;
    const first = state.samples[0]!;
    const last = state.samples[state.samples.length - 1]!;
    const speed = ((last[1] - first[1]) / Math.max(1, last[0] - first[0])) * 1000;
    const next = nearestSnap(state.offset, speed, height);
    place(sheetOffsets(height)[next]);
    onSnapChange(next);
  };

  const tap = () => {
    // The click that ends a drag is not a tap.
    if (draggedRef.current) {
      draggedRef.current = false;
      return;
    }
    onSnapChange(snap === 'peek' ? 'half' : snap === 'half' ? 'full' : 'half');
  };

  const key = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowUp' ? 1 : event.key === 'ArrowDown' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = ORDER[ORDER.indexOf(snap) + step];
    if (next) onSnapChange(next);
  };

  return (
    <section ref={sheetRef} className={styles.sheet} aria-label={title} data-snap={snap}>
      <h2>
        <button
          type="button"
          className={styles.handle}
          aria-label={t('handle', { title })}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onClick={tap}
          onKeyDown={key}
        >
          {title}
        </button>
      </h2>
      <div
        className={styles.content}
        // Whoever tabs into the list has to be able to see it.
        onFocus={() => {
          if (snap === 'peek') onSnapChange('half');
        }}
        // Its height is what shows, so that the end of the list can be reached.
        style={height ? { paddingBottom: sheetOffsets(height)[snap] - FULL_GAP_PX } : undefined}
      >
        {children}
      </div>
    </section>
  );
}
