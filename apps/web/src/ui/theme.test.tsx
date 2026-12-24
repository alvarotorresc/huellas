import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { renderWithTexts } from '../testing/render';
import { THEME_SCRIPT } from './theme-script';
import { ThemeButton } from './ThemeButton';

const root = document.documentElement;
/** What the browser does with the script of a page it has just received. */
const openPage = () => {
  delete root.dataset.theme;
  // eslint-disable-next-line @typescript-eslint/no-implied-eval, @typescript-eslint/no-unsafe-call
  new Function(THEME_SCRIPT)();
};

afterEach(() => {
  delete root.dataset.theme;
  localStorage.clear();
});

describe('the theme', () => {
  it('should follow the system until somebody chooses', () => {
    openPage();

    expect(root.dataset.theme).toBeUndefined();
  });

  it('should change with the button and offer the way back', async () => {
    renderWithTexts(<ThemeButton />);

    await userEvent.click(screen.getByRole('button', { name: 'Cambiar a oscuro' }));
    expect(root.dataset.theme).toBe('dark');
    await userEvent.click(screen.getByRole('button', { name: 'Cambiar a claro' }));

    expect(root.dataset.theme).toBe('light');
  });

  it('should be there on the next page before it is painted', async () => {
    renderWithTexts(<ThemeButton />);
    await userEvent.click(screen.getByRole('button', { name: 'Cambiar a oscuro' }));

    openPage();

    expect(root.dataset.theme).toBe('dark');
  });
});
