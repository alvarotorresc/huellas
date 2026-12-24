import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fakeFeedback, renderWithTexts } from '../testing/render';
import { FacePointPicker } from './FacePointPicker';
import { FACE_GUESS } from './focal';
import type { Focal } from './focal';
import { Photo } from './Photo';
import { PhotoCompare } from './PhotoCompare';
import { SensitivePhoto } from './SensitivePhoto';

function pointer(element: Element, type: string, x: number, time = 0) {
  const event = new MouseEvent(type, { bubbles: true, clientX: x });
  Object.defineProperty(event, 'timeStamp', { value: time });
  fireEvent(element, event);
}

describe('Photo', () => {
  it('should crop around the face', () => {
    renderWithTexts(<Photo src="/a.jpg" alt="Toby" focal={{ x: 0.7, y: 0.3 }} />);

    expect(screen.getByRole('img', { name: 'Toby' }).style.objectPosition).toBe('70% 30%');
  });

  it('should say there is no photo when it cannot load', () => {
    renderWithTexts(<Photo src="/a.jpg" alt="Toby" />);

    fireEvent.error(screen.getByRole('img'));

    expect(screen.getByRole('img', { name: 'Toby' }).textContent).toBe('Sin foto');
  });

  it('should notice a photo that failed before the page was interactive', () => {
    vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true);
    vi.spyOn(HTMLImageElement.prototype, 'currentSrc', 'get').mockReturnValue('/a.jpg');

    renderWithTexts(<Photo src="/a.jpg" alt="" />);

    expect(screen.getByText('Sin foto')).toBeDefined();
  });
});

const PAIR = [
  { src: '/pet.jpg', alt: 'Toby en su ficha', title: 'Toby', detail: 'Foto de su ficha' },
  { src: '/seen.jpg', alt: 'Foto del aviso', title: 'El aviso', detail: 'Martes' },
] as const;

const shown = () => screen.getByRole('dialog').querySelector('[aria-live]')!.textContent;

async function openViewer() {
  renderWithTexts(<PhotoCompare photos={PAIR} />);
  await userEvent.click(screen.getByRole('button', { name: 'Ampliar: Toby en su ficha' }));
  return screen.getByRole('dialog').querySelector('[class*="track"]') as HTMLElement;
}

describe('photo comparison', () => {
  it('should show both photos and open the one that is pressed', async () => {
    renderWithTexts(<PhotoCompare photos={PAIR} />);

    await userEvent.click(screen.getByRole('button', { name: 'Ampliar: Foto del aviso' }));

    expect(shown()).toBe('Foto del aviso');
  });

  it('should change photo with a button, for who does not swipe', async () => {
    await openViewer();

    await userEvent.click(screen.getByRole('radio', { name: 'El aviso' }));

    expect(shown()).toBe('Foto del aviso');
  });

  it('should change photo with a swipe and stop at the ends', async () => {
    const track = await openViewer();
    const window = track.parentElement!;

    pointer(window, 'pointerdown', 100);
    pointer(window, 'pointermove', 160);
    // Nothing on that side: it gives only a little.
    expect(track.style.transform).toContain('18px');
    pointer(window, 'pointerup', 300, 1000);
    expect(shown()).toBe('Toby en su ficha');

    pointer(window, 'pointerdown', 300, 0);
    pointer(window, 'pointermove', 200, 50);
    pointer(window, 'pointerup', 150, 100);
    expect(shown()).toBe('Foto del aviso');
    expect(track.style.transform).toBe('translateX(-100%)');

    pointer(window, 'pointerdown', 100, 0);
    pointer(window, 'pointerup', 104, 1000);
    expect(shown()).toBe('Foto del aviso');
  });

  it('should close', async () => {
    await openViewer();

    await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Ampliar: Toby en su ficha' }),
    );
  });
});

describe('sensitive photo', () => {
  it('should hide the photo until the reader asks, and cover it again', async () => {
    renderWithTexts(<SensitivePhoto src="/hurt.jpg" alt="Foto del aviso" />);
    expect(screen.queryByRole('img', { name: 'Foto del aviso' })).toBeNull();
    expect(screen.getByText('El animal puede estar herido')).toBeDefined();

    await userEvent.click(screen.getByRole('button', { name: 'Ver la foto' }));
    expect(screen.getByRole('img', { name: 'Foto del aviso' })).toBeDefined();

    await userEvent.click(screen.getByRole('button', { name: 'Tapar la foto' }));
    expect(screen.getByText('El animal puede estar herido')).toBeDefined();
  });
});

function Picking({
  onPick,
  initial = null,
}: {
  onPick: (focal: Focal) => void;
  initial?: Focal | null;
}) {
  const [value, setValue] = useState<Focal | null>(initial);
  return (
    <FacePointPicker
      src="/toby.jpg"
      name="Toby"
      value={value}
      onChange={(next) => {
        onPick(next);
        setValue(next);
      }}
    />
  );
}

function renderPicker(initial: Focal | null = null) {
  vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true);
  vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(800);
  vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, 400, 400),
  );
  const onPick = vi.fn();
  const feedback = fakeFeedback();
  renderWithTexts(<Picking onPick={onPick} initial={initial} />, feedback);
  return { onPick, feedback, photo: screen.getByRole('button', { name: /Foto de Toby/ }) };
}

describe('face point', () => {
  it('should keep the tapped point and preview the crops', () => {
    const { onPick, feedback, photo } = renderPicker();

    fireEvent.click(photo, { clientX: 300, clientY: 100, detail: 1 });

    expect(onPick).toHaveBeenCalledWith({ x: 0.75, y: 0.25 });
    expect(feedback.vibrate).toHaveBeenCalledWith('tap');
    expect(screen.getByText('Así se verá')).toBeDefined();
  });

  it('should be set and moved with the keyboard alone', async () => {
    const { onPick, photo } = renderPicker();

    photo.focus();
    await userEvent.keyboard('{Enter}');
    expect(onPick).toHaveBeenLastCalledWith({ x: 0.5, y: 0.4 });

    await userEvent.keyboard('{Shift>}{ArrowRight}{/Shift}{ArrowUp}x');
    const [last] = onPick.mock.lastCall as [Focal];
    expect(last.x).toBeCloseTo(0.6);
    expect(last.y).toBeCloseTo(0.38);
    expect(screen.getByRole('status').textContent).toContain('60 %');
  });

  it('should ask for a tap on the face while the circle is only a guess', () => {
    const { photo } = renderPicker(FACE_GUESS);

    // A little above the middle, which is where a face usually is.
    expect(FACE_GUESS.y).toBeLessThan(0.5);
    expect(screen.getByText('Toca su cara')).toBeDefined();
    expect(screen.getByText('Aún sin tocar: así se recortaría')).toBeDefined();

    fireEvent.click(photo, { clientX: 300, clientY: 100, detail: 1 });

    expect(screen.queryByText('Toca su cara')).toBeNull();
    expect(screen.getByText('Así se verá')).toBeDefined();
  });

  it('should not ask again about a face that somebody pointed at', () => {
    renderPicker({ x: 0.3, y: 0.3 });

    expect(screen.queryByText('Toca su cara')).toBeNull();
  });

  it('should take a tap on the very guess as the answer', () => {
    const { photo } = renderPicker(FACE_GUESS);

    fireEvent.click(photo, { detail: 0 });

    expect(screen.queryByText('Toca su cara')).toBeNull();
  });
});
