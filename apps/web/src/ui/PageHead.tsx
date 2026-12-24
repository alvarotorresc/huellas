import type { ReactNode, Ref } from 'react';
import styles from './PageHead.module.css';

interface Props {
  title: string;
  /** What the page is for, in a sentence. */
  children?: ReactNode;
  /** The way up, above the title. */
  before?: ReactNode;
  ref?: Ref<HTMLHeadingElement>;
}

/** The start of a page that somebody uses: where they are and what it is for. */
export function PageHead({ title, children, before, ref }: Props) {
  return (
    <header className={styles.head}>
      {before}
      <h1 ref={ref} tabIndex={ref ? -1 : undefined}>
        {title}
      </h1>
      {children && <p>{children}</p>}
    </header>
  );
}
