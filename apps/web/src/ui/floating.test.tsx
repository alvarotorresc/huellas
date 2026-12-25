import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithTexts } from '../testing/render';
import { BottomSheet, nearestSnap, sheetOffsets } from './BottomSheet';
import type { SheetSnap } from './BottomSheet';
import { ToastRegion } from './Toast';
import type { ToastMessage } from './Toast';

/** jsdom has no `PointerEvent`: the position travels on a mouse event. */
function pointer(element: Element, type: string, x: number, y = 0, time = 0) {
  const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y });
  Object.defineProperty(event, 'timeStamp', { value: time });
  fireEvent(element, event);
}

function Toasting({ toast, onDismiss }: { toast: ToastMessage; onDismiss: () => void }) {
  const [shown, setShown] = useState<ToastMessage | null>(toast);
  return (
    <ToastRegion
      toast={shown}
      onDismiss={() => {
        onDismiss();
        setShown(null);
      }}
    />
  );
}

const notice = { id: '1', message: 'Respuesta guardada: «No es»', actionLabel: 'Deshacer' };
const box = () => screen.getByText(notice.message).parentElement!;

describe('toast with undo', () => {
  it('should stay until somebody does something', () => {
    vi.useFakeTimers();
    renderWithTexts(<Toasting toast={notice} onDismiss={vi.fn()} />);

    vi.advanceTimersByTime(10 * 60 * 1000);

    expect(screen.getByRole('status').textContent).toContain(notice.message);
  });

  it('should undo and leave', async () => {
    const onAction = vi.fn();
    const onDismiss = vi.fn();
    renderWithTexts(<Toasting toast={{ ...notice, onAction }} onDismiss={onDismiss} />);

    await userEvent.click(screen.getByRole('button', { name: 'Deshacer' }));

    expect(onAction).toHaveBeenCalledOnce();
    expect(onDismiss).toHaveBeenCalledOnce();
    expect(screen.queryByText(notice.message)).toBeNull();
  });

  it('should leave with a swipe, but not with a nudge', () => {
    const onDismiss = vi.fn();
    renderWithTexts(<Toasting toast={notice} onDismiss={onDismiss} />);

    pointer(box(), 'pointerdown', 100);
    pointer(box(), 'pointermove', 130);
    expect(box().style.transform).toBe('translateX(30px)');
    pointer(box(), 'pointerup', 130);
    expect(box().style.transform).toBe('');
    expect(onDismiss).not.toHaveBeenCalled();

    pointer(box(), 'pointerdown', 100);
    pointer(box(), 'pointerup', 200);
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it('should leave with Escape', () => {
    const onDismiss = vi.fn();
    renderWithTexts(<Toasting toast={notice} onDismiss={onDismiss} />);

    fireEvent.keyDown(screen.getByRole('button', { name: 'Deshacer' }), { key: 'Escape' });

    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it('should offer to close what has nothing to undo, also from above', async () => {
    const onDismiss = vi.fn();
    renderWithTexts(
      <ToastRegion
        toast={{ id: '2', message: 'Deshecho' }}
        onDismiss={onDismiss}
        placement="top"
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }));

    expect(onDismiss).toHaveBeenCalledOnce();
  });
});

const HEIGHT = 700;

function Sheet({ initial = 'half' as SheetSnap, onSnap = vi.fn(), onCover = vi.fn() }) {
  const [snap, setSnap] = useState(initial);
  return (
    <BottomSheet
      title="6 animales cerca"
      snap={snap}
      onSnapChange={(next) => {
        onSnap(next);
        setSnap(next);
      }}
      onCoverChange={onCover}
    >
      <button type="button">Nala</button>
    </BottomSheet>
  );
}

function renderSheet(props: Parameters<typeof Sheet>[0] = {}) {
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(HEIGHT);
  renderWithTexts(<Sheet {...props} />);
  const handle = screen.getByRole('button', { name: 'Subir o bajar: 6 animales cerca' });
  const sheet = () => screen.getByRole('region', { name: '6 animales cerca' });
  return { handle, sheet };
}

describe('bottom sheet', () => {
  it('should settle where the finger was heading', () => {
    const { full, half, peek } = sheetOffsets(HEIGHT);

    expect(nearestSnap(half + 20, 0, HEIGHT)).toBe('half');
    expect(nearestSnap(half - 20, -3000, HEIGHT)).toBe('full');
    expect(nearestSnap(half + 20, 3000, HEIGHT)).toBe('peek');
    expect(nearestSnap(full, 0, HEIGHT)).toBe('full');
    expect(nearestSnap(peek, 0, HEIGHT)).toBe('peek');
  });

  it('should go up and down with a tap on its handle', async () => {
    const onCover = vi.fn();
    const { handle, sheet } = renderSheet({ initial: 'peek', onCover });
    expect(sheet().style.transform).toBe(`translateY(${sheetOffsets(HEIGHT).peek}px)`);

    await userEvent.click(handle);
    expect(sheet().dataset.snap).toBe('half');
    await userEvent.click(handle);
    expect(sheet().dataset.snap).toBe('full');
    expect(onCover).toHaveBeenLastCalledWith(HEIGHT - sheetOffsets(HEIGHT).full);
    await userEvent.click(handle);
    expect(sheet().dataset.snap).toBe('half');
  });

  it('should move one height at a time with the arrows', () => {
    const { handle, sheet } = renderSheet();

    fireEvent.keyDown(handle, { key: 'ArrowDown' });
    expect(sheet().dataset.snap).toBe('peek');
    fireEvent.keyDown(handle, { key: 'ArrowDown' });
    expect(sheet().dataset.snap).toBe('peek');
    fireEvent.keyDown(handle, { key: 'ArrowUp' });
    fireEvent.keyDown(handle, { key: 'a' });
    expect(sheet().dataset.snap).toBe('half');
  });

  it('should follow the finger and not take the end of a drag as a tap', () => {
    const onSnap = vi.fn();
    const { handle, sheet } = renderSheet({ onSnap });
    const { half } = sheetOffsets(HEIGHT);

    pointer(handle, 'pointerdown', 0, 400, 0);
    pointer(handle, 'pointermove', 0, 450, 100);
    expect(sheet().style.transform).toBe(`translateY(${Math.round(half + 50)}px)`);
    pointer(handle, 'pointermove', 0, 700, 200);
    pointer(handle, 'pointerup', 0, 700, 210);
    fireEvent.click(handle);

    expect(onSnap).toHaveBeenCalledExactlyOnceWith('peek');
  });

  it('should resist past its ends', () => {
    const { handle, sheet } = renderSheet({ initial: 'full' });
    const { full } = sheetOffsets(HEIGHT);

    pointer(handle, 'pointerdown', 0, 400);
    pointer(handle, 'pointermove', 0, 300);

    expect(sheet().style.transform).toBe(`translateY(${full - 30}px)`);
  });

  it('should open when the keyboard reaches its content', () => {
    const { sheet } = renderSheet({ initial: 'peek' });

    fireEvent.focus(screen.getByRole('button', { name: 'Nala' }));

    expect(sheet().dataset.snap).toBe('half');
  });
});
