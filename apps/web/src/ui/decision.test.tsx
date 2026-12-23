import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fakeFeedback, renderWithTexts } from '../testing/render';
import { CONFIRM_GUARD_MS, DecisionButtons } from './DecisionButtons';
import type { Decision } from './DecisionButtons';

function Deciding({
  onDecide,
  revealsContact,
}: {
  onDecide: (d: Decision) => void;
  revealsContact?: boolean;
}) {
  const [decision, setDecision] = useState<Decision | null>(null);
  return (
    <DecisionButtons
      name="Toby"
      revealsContact={revealsContact}
      decision={decision}
      onDecide={(next) => {
        onDecide(next);
        setDecision(next);
      }}
      onChange={() => setDecision(null)}
    />
  );
}

const button = (name: string) => screen.getByRole('button', { name });

/** A tap at a given moment, since the guard reads the time of the event. */
function tapAt(element: Element, time: number) {
  const event = new MouseEvent('click', { bubbles: true });
  Object.defineProperty(event, 'timeStamp', { value: time });
  act(() => {
    element.dispatchEvent(event);
  });
}

describe('DecisionButtons', () => {
  it('should not accept with one tap', async () => {
    const onDecide = vi.fn();
    renderWithTexts(<Deciding onDecide={onDecide} revealsContact />);

    await userEvent.click(button('Aplica'));

    expect(onDecide).not.toHaveBeenCalled();
    expect(button('Sí, es Toby: ver su contacto')).toBeDefined();
    expect(screen.getByRole('status').textContent).toContain('Toca otra vez');
  });

  it('should take a double tap as one tap', () => {
    const onDecide = vi.fn();
    renderWithTexts(<Deciding onDecide={onDecide} />);
    const primary = button('Aplica');

    tapAt(primary, 1000);
    tapAt(primary, 1000 + CONFIRM_GUARD_MS - 1);
    expect(onDecide).not.toHaveBeenCalled();

    tapAt(primary, 1000 + CONFIRM_GUARD_MS);
    expect(onDecide).toHaveBeenCalledExactlyOnceWith('accepted');
  });

  it('should confirm on the very same button, then move the focus to undo', () => {
    const feedback = fakeFeedback();
    renderWithTexts(<Deciding onDecide={vi.fn()} />, feedback);
    const primary = button('Aplica');

    tapAt(primary, 1000);
    expect(button('Sí, es Toby')).toBe(primary);
    tapAt(primary, 2000);

    expect(screen.getByText('Aplica')).toBeDefined();
    expect(document.activeElement).toBe(button('Cambiar'));
    expect(feedback.vibrate.mock.calls).toEqual([['tap'], ['success']]);
    expect(feedback.play).not.toHaveBeenCalled();
  });

  it.each([
    ['No aplica', 'rejected'],
    ['No estoy seguro', 'unsure'],
  ])('should take "%s" at once and let it be changed', async (name, decision) => {
    const onDecide = vi.fn();
    renderWithTexts(<Deciding onDecide={onDecide} />);

    await userEvent.click(button(name));
    expect(onDecide).toHaveBeenCalledWith(decision);
    expect(document.querySelector(`[data-status="${decision}"]`)).not.toBeNull();

    await userEvent.click(button('Cambiar'));
    expect(document.activeElement).toBe(button('Aplica'));
  });

  it.each(['cancel button', 'Escape key'])('should step back with the %s', async (way) => {
    const onDecide = vi.fn();
    renderWithTexts(<Deciding onDecide={onDecide} />);
    await userEvent.click(button('Aplica'));

    if (way === 'Escape key') fireEvent.keyDown(button('Sí, es Toby'), { key: 'Escape' });
    else await userEvent.click(button('Todavía no'));

    expect(document.activeElement).toBe(button('Aplica'));
    expect(button('No aplica')).toBeDefined();
    expect(onDecide).not.toHaveBeenCalled();
  });

  it('should not answer while the answer is being sent', async () => {
    const onDecide = vi.fn();
    renderWithTexts(
      <DecisionButtons name="Toby" busy decision={null} onDecide={onDecide} onChange={vi.fn()} />,
    );

    await userEvent.click(button('No aplica'));
    await userEvent.click(button('Aplica'));

    expect(onDecide).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Sí, es Toby' })).toBeNull();
  });
});

describe('DecisionButtons before publishing', () => {
  it('should offer only the two answers that change nothing for others', () => {
    renderWithTexts(
      <DecisionButtons
        name="Toby"
        canAccept={false}
        decision={null}
        onDecide={vi.fn()}
        onChange={vi.fn()}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Aplica' })).toBeNull();
    expect(button('No aplica')).toBeDefined();
    expect(button('No estoy seguro')).toBeDefined();
  });
});
