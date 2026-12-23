import type { ReactNode } from 'react';
import styles from './Showcase.module.css';

export function Section({
  id,
  title,
  wide = false,
  children,
}: {
  id: string;
  title: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <section id={id} className={[styles.section, wide && styles.wide].filter(Boolean).join(' ')}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

/** One component in one state, with the name of the state above. */
export function State({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className={styles.state}>
      <p>{name}</p>
      {children}
    </div>
  );
}
