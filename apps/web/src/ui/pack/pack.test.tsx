import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { fakeFeedback, renderWithTexts } from '../../testing/render';
import { DecisionButtons } from '../DecisionButtons';
import { MatchExplanation } from '../MatchExplanation';
import { PhotoCompare } from '../PhotoCompare';
import { SensitivePhoto } from '../SensitivePhoto';
import { ErrorState, OfflineBanner } from '../States';
import { PACK_CHARACTERS } from './drawings';
import { Homecoming } from './Homecoming';
import { PackCharacter } from './PackCharacter';
import { StepDachshund } from './StepDachshund';

describe('pack characters', () => {
  it.each(PACK_CHARACTERS)('should draw %s as decoration', (character) => {
    const { container } = renderWithTexts(<PackCharacter character={character} />);
    const svg = container.querySelector('svg')!;

    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.dataset.mood).toBe(character === 'loafcat' ? 'asleep' : 'calm');
    expect(svg.querySelectorAll('path').length).toBeGreaterThan(2);
  });

  it('should be named where the screen is about them', () => {
    renderWithTexts(<PackCharacter character="podenco" named mood="happy" look={[1, -1]} />);
    const image = screen.getByRole('img', { name: 'Antena' });

    expect(image.style.getPropertyValue('--look-x')).toBe('1');
    expect(image.style.getPropertyValue('--look-y')).toBe('-1');
  });

  it('should blink once, not for ever', () => {
    vi.useFakeTimers();
    const { container } = renderWithTexts(<PackCharacter character="podenco" blink />);
    const svg = container.querySelector('svg')!;

    act(() => {
      vi.advanceTimersByTime(1300);
    });
    expect(svg.dataset.blinking).toBe('true');
    act(() => {
      vi.advanceTimersByTime(130);
    });
    expect(svg.dataset.blinking).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('should grow its back with each step of a form', () => {
    const { container } = renderWithTexts(
      <>
        <StepDachshund step={1} />
        <StepDachshund step={3} tall />
      </>,
    );

    const widths = [...container.querySelectorAll('svg')].map((svg) => svg.getAttribute('viewBox'));
    expect(widths).toEqual(['0 0 350 200', '0 0 438 200']);
  });
});

describe('coming home', () => {
  const home = (celebrate: boolean) => (
    <Homecoming
      name="Toby"
      photo={{ src: '/toby.jpg' }}
      celebrate={celebrate}
      onShare={vi.fn()}
      onSave={vi.fn()}
    >
      Volvió el jueves.
    </Homecoming>
  );

  it('should sound and vibrate once, at the moment it happens', () => {
    const feedback = fakeFeedback();
    const view = renderWithTexts(home(true), feedback);
    view.rerender(home(true));

    expect(feedback.play).toHaveBeenCalledExactlyOnceWith('home');
    expect(feedback.vibrate).toHaveBeenCalledExactlyOnceWith('success');
    expect(screen.getByRole('heading', { name: 'Toby ya está en casa' })).toBeDefined();
  });

  it('should be silent when it is only looked at again', async () => {
    const feedback = fakeFeedback();
    renderWithTexts(home(false), feedback);

    await userEvent.click(screen.getByRole('button', { name: 'Compartir' }));

    expect(feedback.play).not.toHaveBeenCalled();
    expect(document.querySelectorAll('[data-pack][data-mood="happy"]')).toHaveLength(4);
  });

  it('should seat one of them in the doorway when there is no photo', () => {
    renderWithTexts(<Homecoming name="Misi">Gracias.</Homecoming>);

    const animals = document.querySelectorAll('[data-pack]');
    expect(animals).toHaveLength(4);
    expect(new Set([...animals].map((animal) => animal.getAttribute('data-pack'))).size).toBe(4);
    expect(document.querySelector('img')).toBeNull();
  });
});

// The rule of README.md: no mascot while deciding or when something fails.
describe('where the pack never appears', () => {
  const nothing = vi.fn();
  const side = { src: '/a.jpg', alt: 'Toby', detail: 'Ficha' };

  it.each([
    [
      'the three decision buttons',
      <DecisionButtons key="a" name="Toby" decision={null} onDecide={nothing} onChange={nothing} />,
    ],
    [
      'an answered sighting',
      <DecisionButtons
        key="b"
        name="Toby"
        decision="accepted"
        onDecide={nothing}
        onChange={nothing}
      />,
    ],
    [
      'the comparison of photos',
      <PhotoCompare
        key="c"
        photos={[
          { ...side, title: 'Toby' },
          { ...side, title: 'El aviso' },
        ]}
      />,
    ],
    ['the match explanation', <MatchExplanation key="d" score={100} agrees={['a']} doubts={[]} />],
    [
      'a failure',
      <ErrorState key="e" title="No" body="No" retryLabel="Otra vez" onRetry={nothing} />,
    ],
    ['the offline banner', <OfflineBanner key="f" draft />],
    ['a sensitive photo', <SensitivePhoto key="g" src="/a.jpg" alt="Aviso" />],
  ])('should not be in %s', (_where, ui) => {
    const { container } = renderWithTexts(ui);

    expect(container.querySelector('[data-pack]')).toBeNull();
  });
});
