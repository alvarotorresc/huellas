import { useTranslations } from 'next-intl';
import styles from './ExampleTag.module.css';

/**
 * Goes on anything invented, so that nobody takes it for real: a case, a figure or a
 * card drawn to explain something. By default it only says "example".
 */
export function ExampleTag({ children }: { children?: string }) {
  const t = useTranslations('common');

  return <span className={styles.example}>{children ?? t('example')}</span>;
}
