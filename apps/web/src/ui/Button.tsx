'use client';

import Link from 'next/link';
import type { ButtonHTMLAttributes, ComponentProps, MouseEvent, ReactNode, Ref } from 'react';
import styles from './Button.module.css';
import { Spinner } from './Spinner';

interface Look {
  /** One primary per screen: it is the thing to do there. */
  variant?: 'primary' | 'secondary' | 'text';
  icon?: ReactNode;
  /** Takes the width of its content instead of the whole row. */
  inline?: boolean;
  /** For a bar or a card, where the usual one weighs too much. */
  small?: boolean;
  className?: string;
}

const lookOf = ({ variant = 'primary', inline, small, className }: Look) =>
  [styles.button, styles[variant], inline && styles.inline, small && styles.small, className]
    .filter(Boolean)
    .join(' ');

interface Props extends Look, Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className'> {
  /** Keeps the focus where it is and ignores presses while something is sent. */
  loading?: boolean;
  loadingLabel?: string;
  ref?: Ref<HTMLButtonElement>;
}

export function Button({
  variant,
  icon,
  loading = false,
  loadingLabel,
  inline,
  small,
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
      className={lookOf({ variant, inline, small, className })}
      aria-busy={loading || undefined}
      aria-disabled={loading || undefined}
      onClick={press}
    >
      {loading ? <Spinner /> : icon}
      {loading ? (loadingLabel ?? children) : children}
    </button>
  );
}

/** What looks like a button and goes somewhere: a link, so that it opens as one. */
export function ButtonLink({
  variant,
  icon,
  inline,
  small,
  className,
  children,
  ...rest
}: Look & Omit<ComponentProps<typeof Link>, 'className'>) {
  return (
    <Link {...rest} className={lookOf({ variant, inline, small, className })}>
      {icon}
      {children}
    </Link>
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
