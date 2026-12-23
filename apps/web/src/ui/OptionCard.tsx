import type { Icon } from '@phosphor-icons/react';
import styles from './OptionCard.module.css';

interface Props {
  icon: Icon;
  title: string;
  detail?: string;
  onClick: () => void;
  'data-show'?: 'pressed' | 'focus';
}

/** An answer that needs a sentence. Two of them side by side weigh the same. */
export function OptionCard({ icon: Glyph, title, detail, onClick, ...rest }: Props) {
  return (
    <button type="button" className={styles.option} onClick={onClick} {...rest}>
      <Glyph weight="bold" aria-hidden="true" />
      <span>
        <span className={styles.title}>{title}</span>
        {detail && <span className={styles.detail}>{detail}</span>}
      </span>
    </button>
  );
}
