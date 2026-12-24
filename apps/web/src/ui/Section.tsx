import type { ReactNode } from 'react';
import styles from './Section.module.css';

interface Props {
  /**
   * The ground of the band. `warm` is for the start of a page, `tint` tells one part
   * from the next and `home` is only for animals that are back.
   */
  surface?: 'tint' | 'warm' | 'home';
  id?: string;
  /** Names it for a screen reader, with the `id` of its title. */
  labelledBy?: string;
  className?: string;
  children: ReactNode;
}

/** A part of a page, from side to side, with its content in line with the header. */
export function Section({ surface, id, labelledBy, className, children }: Props) {
  return (
    <section
      id={id}
      aria-labelledby={labelledBy}
      className={[styles.section, className].filter(Boolean).join(' ')}
      data-surface={surface}
    >
      {children}
    </section>
  );
}
