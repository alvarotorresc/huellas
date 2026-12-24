// What is missing or wrong, next to its question. `StepForm` takes the reader there.
import { WarningCircle } from '@phosphor-icons/react/dist/ssr';
import styles from './Problem.module.css';

export function Problem({ children }: { children?: string | false }) {
  return (
    <p role="alert" className={styles.problem} data-problem={children ? '' : undefined}>
      {children && (
        <>
          <WarningCircle weight="bold" aria-hidden="true" />
          <span>{children}</span>
        </>
      )}
    </p>
  );
}
