'use client';

import { Moon, Sun } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useHydrated } from '../features/shell/useHydrated';
import { chooseTheme, useTheme } from './theme';
import styles from './ThemeButton.module.css';

/** Changes between light and dark. It shows the one it changes to. */
export function ThemeButton() {
  const t = useTranslations('shell');
  const hydrated = useHydrated();
  const dark = useTheme() === 'dark';
  const Icon = dark ? Sun : Moon;
  const label = t(dark ? 'toLight' : 'toDark');

  // Without scripts it could do nothing: only its place is kept.
  if (!hydrated) return <span className={styles.button} />;

  return (
    <button
      type="button"
      className={styles.button}
      aria-label={label}
      title={label}
      onClick={() => chooseTheme(dark ? 'light' : 'dark')}
    >
      <Icon weight="bold" aria-hidden="true" />
    </button>
  );
}
