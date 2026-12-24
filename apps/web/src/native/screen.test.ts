import { afterEach, describe, expect, it, vi } from 'vitest';
import { colorAt, toHex, watchEdges } from './screen';

afterEach(() => {
  document.body.innerHTML = '';
  document.body.removeAttribute('style');
});

describe('the colour under the system bars', () => {
  it('should read the colours a browser computes', () => {
    expect(toHex('rgb(255, 147, 127)')).toBe('#ff937f');
    expect(toHex('rgba(34, 5, 15, 1)')).toBe('#22050f');
    expect(toHex('rgb(34 5 15 / 0.95)')).toBe('#22050f');
    expect(toHex('color(srgb 1 0.5 0)')).toBe('#ff8000');
  });

  it('should not take a colour that lets through what is under it', () => {
    expect(toHex('rgba(0, 0, 0, 0)')).toBeNull();
    expect(toHex('rgba(67, 10, 29, 0.35)')).toBeNull();
    expect(toHex('transparent')).toBeNull();
    expect(toHex('rgb(a, b, c)')).toBeNull();
  });

  it('should take the first solid background under the point', () => {
    document.body.innerHTML =
      '<header style="background-color: rgb(255, 147, 127)"><h1>Hola</h1></header>';
    document.elementFromPoint = () => document.querySelector('h1');

    expect(colorAt(10, 1)).toBe('#ff937f');
  });

  it('should not take the colour of a card that does not reach the sides', async () => {
    document.body.style.backgroundColor = 'rgb(255, 255, 255)';
    document.body.innerHTML = '<div style="background-color: rgb(67, 10, 29)">Perro</div>';
    // The card is in the middle of the screen, the page is what shows by its sides.
    document.elementFromPoint = (x) => (x < 16 ? document.body : document.querySelector('div'));
    vi.stubGlobal('requestAnimationFrame', (step: () => void) => window.setTimeout(step, 0));
    const paint = vi.fn();

    const stop = watchEdges(paint);

    await vi.waitFor(() =>
      expect(paint).toHaveBeenLastCalledWith({ top: '#ffffff', bottom: '#ffffff' }),
    );
    stop();
  });

  it('should paint once, and again only when the edges change', async () => {
    document.body.style.backgroundColor = 'rgb(255, 246, 243)';
    document.elementFromPoint = () => null;
    vi.stubGlobal('requestAnimationFrame', (step: () => void) => window.setTimeout(step, 0));
    const paint = vi.fn();

    const stop = watchEdges(paint);
    await vi.waitFor(() => expect(paint).toHaveBeenCalledTimes(1));
    document.body.append(document.createElement('p'));
    await new Promise((resolve) => window.setTimeout(resolve, 10));
    expect(paint).toHaveBeenCalledTimes(1);

    document.body.style.backgroundColor = 'rgb(34, 5, 15)';
    await vi.waitFor(() =>
      expect(paint).toHaveBeenLastCalledWith({ top: '#22050f', bottom: '#22050f' }),
    );
    stop();
  });
});
