import { render, renderHook, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { HAPTIC_PATTERNS, SOUNDS, webFeedback, whistle } from './feedback';
import type { SoundName } from './feedback';
import { FeedbackProvider, useFeedback } from './FeedbackContext';

function fakeParam() {
  return {
    value: 0,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  };
}

function fakeAudio() {
  const oscillators: { start: ReturnType<typeof vi.fn> }[] = [];
  const node = () => ({ connect: vi.fn((next: unknown) => next) });
  class Context {
    currentTime = 0;
    destination = {};
    resume = vi.fn(() => Promise.resolve());
    createGain = () => ({ ...node(), gain: fakeParam() });
    createOscillator = () => {
      const oscillator = { ...node(), frequency: fakeParam(), start: vi.fn(), stop: vi.fn() };
      oscillators.push(oscillator);
      return oscillator;
    };
  }
  vi.stubGlobal('AudioContext', Context);
  return oscillators;
}

function touchScreen(coarse: boolean, activated = true) {
  const vibrate = vi.fn();
  vi.stubGlobal('navigator', { vibrate, userActivation: { hasBeenActive: activated } });
  vi.stubGlobal('matchMedia', () => ({ matches: coarse }));
  return vibrate;
}

describe('web feedback', () => {
  it.each(Object.keys(SOUNDS) as SoundName[])('should whistle every note of %s', (name) => {
    const oscillators = fakeAudio();

    webFeedback().play(name);

    // The note and its harmonic.
    expect(oscillators).toHaveLength(SOUNDS[name].length * 2);
  });

  it('should slide when a note goes somewhere else', () => {
    const oscillators: ReturnType<typeof fakeParam>[] = [];
    fakeAudio();
    const context = new AudioContext();
    const create = context.createOscillator.bind(context);
    context.createOscillator = () => {
      const oscillator = create();
      oscillators.push(oscillator.frequency as unknown as ReturnType<typeof fakeParam>);
      return oscillator;
    };

    whistle(context, { from: 400, to: 800, at: 0, length: 1, peak: 0.3, attack: 0.02 }, 0);

    expect(oscillators[0]!.exponentialRampToValueAtTime).toHaveBeenLastCalledWith(800, 0.8);
  });

  it('should stay quiet when sounds are off or cannot play', () => {
    const oscillators = fakeAudio();
    webFeedback({ sound: () => false }).play('home');
    expect(oscillators).toHaveLength(0);

    vi.stubGlobal('AudioContext', undefined);
    expect(() => webFeedback().play('home')).not.toThrow();
  });

  it('should ask to respect the silent switch where it can', () => {
    fakeAudio();
    const audioSession = { type: 'auto' };
    vi.stubGlobal('navigator', { audioSession });

    webFeedback().play('sighting');

    expect(audioSession.type).toBe('ambient');
  });

  it('should vibrate with the pattern on a touch screen', () => {
    const vibrate = touchScreen(true);

    webFeedback().vibrate('held');

    expect(vibrate).toHaveBeenCalledWith(HAPTIC_PATTERNS.held);
  });

  it.each([
    ['there is a mouse', () => touchScreen(false), {}],
    ['nothing has been touched yet', () => touchScreen(true, false), {}],
    ['vibration is off', () => touchScreen(true), { haptics: () => false }],
  ])('should not vibrate when %s', (_reason, device, settings) => {
    const vibrate = device();

    webFeedback(settings).vibrate('tap');

    expect(vibrate).not.toHaveBeenCalled();
  });

  it('should do nothing where there is no vibration, as on iPhone', () => {
    vi.stubGlobal('navigator', {});

    expect(() => webFeedback().vibrate('tap')).not.toThrow();
  });

  it('should be replaceable by the application', () => {
    const native = { play: vi.fn(), vibrate: vi.fn() };
    function Press() {
      const feedback = useFeedback();
      return <button onClick={() => feedback.vibrate('tap')}>ok</button>;
    }

    render(
      <FeedbackProvider value={native}>
        <Press />
      </FeedbackProvider>,
    );
    screen.getByRole('button').click();

    expect(native.vibrate).toHaveBeenCalledWith('tap');
    expect(renderHook(useFeedback).result.current).toHaveProperty('play');
  });
});
