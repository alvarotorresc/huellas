'use client';

import type { ButtonHTMLAttributes, ReactNode } from 'react';
import styles from './ToggleChip.module.css';

interface Props extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange'> {
  pressed: boolean;
  onChange: (pressed: boolean) => void;
  icon?: ReactNode;
  /** The kind of animal it is about, which gives the icon its colour. */
  status?: 'lost' | 'seen' | 'inCustody';
}

export function ToggleChip({
  pressed,
  onChange,
  icon,
  status,
  className,
  children,
  ...rest
}: Props) {
  return (
    <button
      type="button"
      {...rest}
      className={[styles.chip, className].filter(Boolean).join(' ')}
      data-status={status}
      aria-pressed={pressed}
      onClick={() => onChange(!pressed)}
    >
      {icon}
      {children}
    </button>
  );
}
