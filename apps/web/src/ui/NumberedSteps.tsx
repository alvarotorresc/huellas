import type { ReactNode } from 'react';
import styles from './NumberedSteps.module.css';

interface Step {
  title: string;
  body?: ReactNode;
}

/** What to do, in order. */
export function NumberedSteps({ steps }: { steps: readonly Step[] }) {
  return (
    <ol className={styles.steps}>
      {steps.map(({ title, body }) => (
        <li key={title}>
          <h3>{title}</h3>
          {body && <p>{body}</p>}
        </li>
      ))}
    </ol>
  );
}
