import { describe, expect, it, vi } from 'vitest';
import { enter, FADE_MS, prefersReducedMotion } from './motion';

function element() {
  const node = document.createElement('div');
  const animate = vi.fn();
  node.animate = animate;
  return { node, animate };
}

describe('scripted motion', () => {
  it('should move from where it is told to its own place', () => {
    const { node, animate } = element();

    enter(node, { transform: 'translateY(8px)' }, { duration: 200, delay: 40 });

    expect(animate).toHaveBeenCalledWith(
      [{ transform: 'translateY(8px)' }, {}],
      expect.objectContaining({ duration: 200, delay: 40, fill: 'backwards' }),
    );
  });

  it('should only fade with reduced motion asked on the document', () => {
    document.documentElement.dataset.motion = 'reduced';
    const { node, animate } = element();

    enter(node, { transform: 'translateY(100%)' }, { duration: 420 });

    expect(animate).toHaveBeenCalledWith([{ opacity: 0 }, { opacity: 1 }], {
      duration: FADE_MS,
    });
  });

  it('should follow the setting of the system', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));

    expect(prefersReducedMotion()).toBe(true);
  });

  it('should accept that there is nothing to animate', () => {
    expect(() => enter(null, {})).not.toThrow();
  });
});
