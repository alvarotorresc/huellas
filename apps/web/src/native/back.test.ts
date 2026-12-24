import { afterEach, describe, expect, it, vi } from 'vitest';
import { goBackOneStep } from './back';
import type { Back } from './back';

function phone(state: Partial<Back> = {}) {
  const calls = { goBack: vi.fn(), goHome: vi.fn(), leave: vi.fn() };
  goBackOneStep({ canGoBack: true, atHome: false, ...calls, ...state });
  return calls;
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('the back button of Android', () => {
  it('should close the dialog on top and nothing else', () => {
    document.body.innerHTML = '<dialog open id="under"></dialog><dialog open id="over"></dialog>';
    const over = document.querySelector<HTMLDialogElement>('#over')!;
    const close = vi.fn();
    over.close = close;

    const calls = phone();

    expect(close).toHaveBeenCalled();
    expect(calls.goBack).not.toHaveBeenCalled();
  });

  it('should leave open a dialog that refuses to be cancelled', () => {
    document.body.innerHTML = '<dialog open></dialog>';
    const dialog = document.querySelector('dialog')!;
    const close = vi.fn();
    dialog.close = close;
    dialog.addEventListener('cancel', (event) => event.preventDefault());

    phone();

    expect(close).not.toHaveBeenCalled();
  });

  it('should press the arrow of the screen, so that both agree', () => {
    document.body.innerHTML = '<button data-back>Atrás</button>';
    const pressed = vi.fn();
    document.querySelector('button')!.addEventListener('click', pressed);

    const calls = phone();

    expect(pressed).toHaveBeenCalled();
    expect(calls.goBack).not.toHaveBeenCalled();
  });

  it('should ignore an arrow that is not shown', () => {
    document.body.innerHTML = '<button data-back>Atrás</button>';
    const button = document.querySelector('button')!;
    button.checkVisibility = () => false;
    const pressed = vi.fn();
    button.addEventListener('click', pressed);

    const calls = phone();

    expect(pressed).not.toHaveBeenCalled();
    expect(calls.goBack).toHaveBeenCalled();
  });

  it('should lower a sheet that covers the screen', () => {
    document.body.innerHTML = '<section data-snap="full"><h2><button>Lista</button></h2></section>';
    const keys: string[] = [];
    document.querySelector('button')!.addEventListener('keydown', (event) => keys.push(event.key));

    const calls = phone();

    expect(keys).toEqual(['ArrowDown']);
    expect(calls.goBack).not.toHaveBeenCalled();
  });

  it('should go back a step, or home after entering by a link', () => {
    expect(phone().goBack).toHaveBeenCalled();
    expect(phone({ canGoBack: false }).goHome).toHaveBeenCalled();
  });

  it('should leave the application only from its front door', () => {
    const calls = phone({ atHome: true });

    expect(calls.leave).toHaveBeenCalled();
    expect(calls.goBack).not.toHaveBeenCalled();
  });
});
