'use client';

// A button that opens a list of places under it. It is a disclosure and not a menu of
// an application: the links inside are plain links, in the order they are read.
import { CaretDown } from '@phosphor-icons/react/dist/ssr';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import styles from './Header.module.css';
import { useHydrated } from './useHydrated';

interface Props {
  label: string;
  /** Where the button goes before any script has run, when it could open nothing. */
  href: string;
  icon?: ReactNode;
  /** The page on screen is one of those inside. */
  current?: boolean;
  /** Opens towards the left, when the button is at the right edge. */
  end?: boolean;
  children: ReactNode;
}

export function Dropdown({ label, href, icon, current = false, end = false, children }: Props) {
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  if (!hydrated) {
    return (
      <div className={styles.dropdown} data-current={current || undefined}>
        <Link href={href} className={styles.place}>
          {icon}
          {label}
          <CaretDown className={styles.caret} weight="bold" aria-hidden="true" />
        </Link>
      </div>
    );
  }

  return (
    <div ref={rootRef} className={styles.dropdown} data-current={current || undefined}>
      <button
        ref={buttonRef}
        type="button"
        className={styles.place}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen(!open)}
      >
        {icon}
        {label}
        <CaretDown className={styles.caret} weight="bold" aria-hidden="true" />
      </button>
      {open && (
        <div
          id={panelId}
          className={[styles.panel, end && styles.end].filter(Boolean).join(' ')}
          // Following a link leaves nothing open behind.
          onClick={(event) => (event.target as Element).closest('a') && setOpen(false)}
        >
          {children}
        </div>
      )}
    </div>
  );
}
