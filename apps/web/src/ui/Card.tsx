import type { ReactNode } from 'react';
import styles from './Card.module.css';

interface Props {
  className?: string;
  children: ReactNode;
}

/** A box for one thing among others. What only has words needs no box. */
export function Card({ className, children }: Props) {
  return <div className={[styles.card, className].filter(Boolean).join(' ')}>{children}</div>;
}
