// Light, unless the person chose dark in this browser. The system is not asked:
// the web is designed in light, and dark is one tap away on every page.
import { useSyncExternalStore } from 'react';
import { readStored, writeStored } from '../api/storage';
import { THEME_COLORS } from './theme-colors';
import { THEME_NAME } from './theme-script';

export type Theme = keyof typeof THEME_COLORS;

function subscribe(changed: () => void): () => void {
  const observer = new MutationObserver(changed);
  observer.observe(document.documentElement, { attributeFilter: ['data-theme'] });
  return () => observer.disconnect();
}

const current = (): Theme => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');

/** The theme in use. */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, current, () => 'light');
}

/**
 * A page that does not exist is drawn whole by the browser, where the script of the
 * head never runs: there the choice is read again.
 */
export function restoreTheme(): void {
  const root = document.documentElement;
  if (!root.dataset.theme && readStored(THEME_NAME) === 'dark') root.dataset.theme = 'dark';
}

/** What the browser paints around the page goes with it. */
export function paintBrowser(theme: Theme): void {
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[theme]);
}

/** Keeps a theme for this and the next visits. */
export function chooseTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  writeStored(THEME_NAME, theme);
}
