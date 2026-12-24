// Light or dark: what the person chose in this browser, else what the system says.
import { useSyncExternalStore } from 'react';
import { writeStored } from '../api/storage';
import { THEME_NAME } from './theme-script';

export type Theme = 'light' | 'dark';

const query = () => window.matchMedia('(prefers-color-scheme: dark)');

function subscribe(changed: () => void): () => void {
  const media = query();
  media.addEventListener('change', changed);
  const observer = new MutationObserver(changed);
  observer.observe(document.documentElement, { attributeFilter: ['data-theme'] });
  return () => {
    media.removeEventListener('change', changed);
    observer.disconnect();
  };
}

function current(): Theme {
  const pinned = document.documentElement.dataset.theme;
  if (pinned === 'light' || pinned === 'dark') return pinned;
  return query().matches ? 'dark' : 'light';
}

/** The theme in use: the one pinned on the document, else the system's. */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, current, () => 'light');
}

/** Keeps a theme for this and the next visits. */
export function chooseTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  writeStored(THEME_NAME, theme);
}
