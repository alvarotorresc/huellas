import { appConfig } from '@huellas/shared';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithTexts } from '../testing/render';
import { THEME_COLORS } from './theme-colors';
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
  it('should be light until somebody chooses, whatever the system says', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn() }));
    openPage();
    renderWithTexts(<ThemeButton />);

    expect(root.dataset.theme).toBeUndefined();
    expect(screen.getByRole('button', { name: 'Poner el modo oscuro' })).toBeDefined();
  });

  it('should keep the theme that somebody had already chosen', () => {
    localStorage.setItem(`${appConfig.applicationId}:theme`, 'light');
    openPage();
    expect(root.dataset.theme).toBeUndefined();

    localStorage.setItem(`${appConfig.applicationId}:theme`, 'dark');
    openPage();
    expect(root.dataset.theme).toBe('dark');
  });

  it('should be remembered on a page whose script never ran', () => {
    localStorage.setItem(`${appConfig.applicationId}:theme`, 'dark');
    renderWithTexts(<ThemeButton />);

    expect(root.dataset.theme).toBe('dark');
  });

  it('should paint the browser around the page with it', async () => {
    document.head.innerHTML = '<meta name="theme-color" content="#ffffff" />';
    renderWithTexts(<ThemeButton />);

    await userEvent.click(screen.getByRole('button', { name: 'Poner el modo oscuro' }));

    expect(document.querySelector('meta')!.content).toBe(THEME_COLORS.dark);
    document.head.innerHTML = '';
  });

  it('should change with the button and offer the way back', async () => {
    renderWithTexts(<ThemeButton />);

    await userEvent.click(screen.getByRole('button', { name: 'Poner el modo oscuro' }));
    expect(root.dataset.theme).toBe('dark');
    await userEvent.click(screen.getByRole('button', { name: 'Poner el modo claro' }));

    expect(root.dataset.theme).toBe('light');
  });

  it('should be there on the next page before it is painted', async () => {
    renderWithTexts(<ThemeButton />);
    await userEvent.click(screen.getByRole('button', { name: 'Poner el modo oscuro' }));

    openPage();

    expect(root.dataset.theme).toBe('dark');
  });
});
