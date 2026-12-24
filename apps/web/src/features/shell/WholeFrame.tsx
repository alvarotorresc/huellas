import type { ReactNode } from 'react';
import { Shell } from './Shell';
import styles from './WholeFrame.module.css';

/**
 * Without the bar of a phone, as a form, but with all the room of the page. What is
 * inside was made to stand alone, so it is told that its edges are the ones of this.
 */
export function WholeFrame({ children }: { children: ReactNode }) {
  return (
    <Shell tabs={false}>
      <div className={styles.whole}>{children}</div>
    </Shell>
  );
}
