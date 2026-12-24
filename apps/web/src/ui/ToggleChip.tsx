'use client';

import type { ButtonHTMLAttributes, ReactNode } from 'react';
import styles from './ToggleChip.module.css';

interface Props extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange'> {
  pressed: boolean;
  onChange: (pressed: boolean) => void;
  icon?: ReactNode;
  /** White with a dark edge, to be read on top of a map. */
  floating?: boolean;
}

export function ToggleChip({
  pressed,
  onChange,
  icon,
  floating = false,
  className,
  children,
  ...rest
}: Props) {
  return (
    <button
      type="button"
      {...rest}
      className={[styles.chip, floating && styles.floating, className].filter(Boolean).join(' ')}
      aria-pressed={pressed}
      onClick={() => onChange(!pressed)}
    >
      {icon}
      {children}
    </button>
  );
}
