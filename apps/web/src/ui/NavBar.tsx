import type { Icon } from '@phosphor-icons/react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import styles from './NavBar.module.css';

export interface NavItem {
  key: string;
  label: string;
  href: string;
  icon: Icon;
  current?: boolean;
  /** Something is waiting there. A dot, never a number. */
  badge?: boolean;
}

export function NavBar({ items }: { items: NavItem[] }) {
  const t = useTranslations('nav');

  return (
    <nav className={styles.wrap} aria-label={t('label')}>
      <div className={styles.nav}>
        {items.map(({ key, label, href, icon: Glyph, current, badge }) => (
          <Link
            key={key}
            href={href}
            className={styles.item}
            aria-current={current ? 'page' : undefined}
          >
            <Glyph weight={current ? 'fill' : 'bold'} aria-hidden="true" />
            <span className={styles.label}>{label}</span>
            {badge && (
              <span className={styles.badge}>
                <span className="visually-hidden">{t('pending')}</span>
              </span>
            )}
          </Link>
        ))}
      </div>
    </nav>
  );
}
