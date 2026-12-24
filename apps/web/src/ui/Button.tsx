'use client';

import type { ButtonHTMLAttributes, MouseEvent, ReactNode, Ref } from 'react';
import styles from './Button.module.css';
import { Spinner } from './Spinner';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'text';
  icon?: ReactNode;
  /** Keeps the focus where it is and ignores presses while something is sent. */
  loading?: boolean;
  loadingLabel?: string;
  /** Takes the width of its content instead of the whole row. */
  inline?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

export function Button({
  variant = 'primary',
  icon,
  loading = false,
  loadingLabel,
  inline = false,
  className,
  children,
  onClick,
  type = 'button',
  ...rest
}: Props) {
  const press = (event: MouseEvent<HTMLButtonElement>) => {
    if (loading) {
      event.preventDefault();
      return;
    }
    onClick?.(event);
  };

  return (
    <button
      {...rest}
      type={type}
      className={[styles.button, styles[variant], inline && styles.inline, className]
        .filter(Boolean)
        .join(' ')}
      aria-busy={loading || undefined}
      aria-disabled={loading || undefined}
      onClick={press}
    >
      {loading ? <Spinner /> : icon}
      {loading ? (loadingLabel ?? children) : children}
    </button>
  );
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** What the button does, since the icon alone says nothing to a screen reader. */
  label: string;
  /** A solid square behind it, for buttons that sit on a photo or a map. */
  solid?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

export function IconButton({
  label,
  solid = false,
  className,
  children,
  ...rest
}: IconButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      aria-label={label}
      className={[styles.icon, solid && styles.solid, className].filter(Boolean).join(' ')}
    >
      {children}
    </button>
  );
}
