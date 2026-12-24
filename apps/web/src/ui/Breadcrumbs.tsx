import { ArrowLeft } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import styles from './Breadcrumbs.module.css';

interface Crumb {
  label: string;
  href: string;
}

/**
 * The way up from a page inside another. With one step it is the way back, in words;
 * with more, the whole path, and the page itself closes it.
 */
export function Breadcrumbs({ path, current }: { path: readonly Crumb[]; current?: string }) {
  const t = useTranslations('common');
  const alone = path.length === 1 && !current;

  return (
    <nav className={styles.crumbs} aria-label={t('breadcrumbs')}>
      <ol>
        {path.map(({ label, href }) => (
          <li key={href}>
            {alone && <ArrowLeft weight="bold" aria-hidden="true" />}
            <Link href={href}>{label}</Link>
          </li>
        ))}
        {current && (
          <li>
            <span aria-current="page">{current}</span>
          </li>
        )}
      </ol>
    </nav>
  );
}
