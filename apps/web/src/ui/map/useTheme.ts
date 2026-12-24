import { useSyncExternalStore } from 'react';
import type { MapTheme } from './style';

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

function current(): MapTheme {
  const pinned = document.documentElement.dataset.theme;
  if (pinned === 'light' || pinned === 'dark') return pinned;
  return query().matches ? 'dark' : 'light';
}

/** The theme in use: the one pinned on the document, else the system's. */
export function useTheme(): MapTheme {
  return useSyncExternalStore(subscribe, current, () => 'light');
}
