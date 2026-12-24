import type { Icon } from '@phosphor-icons/react';
import { CaretDown } from '@phosphor-icons/react/dist/ssr';
import type { ReactNode } from 'react';
import { IconTile } from './IconTile';
import styles from './Questions.module.css';
import type { Tone } from './tone';

export interface QuestionItem {
  question: string;
  answer: ReactNode;
  icon: Icon;
  tone?: Tone;
}

/** Questions that open where they are, also before any script has run. */
export function Questions({ items }: { items: readonly QuestionItem[] }) {
  return (
    <div>
      {items.map(({ question, answer, icon, tone = 'coral' }) => (
        <details key={question} className={styles.item} data-tone={tone}>
          <summary>
            <IconTile icon={icon} tone={tone} />
            <span>{question}</span>
            <CaretDown className={styles.caret} weight="bold" aria-hidden="true" />
          </summary>
          <div className={styles.answer}>{answer}</div>
        </details>
      ))}
    </div>
  );
}
