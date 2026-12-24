import type { Icon } from '@phosphor-icons/react';
import Link from 'next/link';
import styles from './BigAction.module.css';

interface Props {
  /** `lost` is the loud one; `found` asks for half a minute. */
  tone: 'lost' | 'found';
  title: string;
  detail: string;
  icon: Icon;
  href: string;
  'data-show'?: 'pressed' | 'focus';
}

/** The two doors of the home screen. */
export function BigAction({ tone, title, detail, icon: Glyph, href, ...rest }: Props) {
  return (
    <Link href={href} className={[styles.action, styles[tone]].join(' ')} {...rest}>
      <span>
        <span className={styles.title}>{title}</span>
        <span className={styles.detail}>{detail}</span>
      </span>
      <Glyph weight="bold" aria-hidden="true" />
    </Link>
  );
}
