// The frame of every page: the header, what the page is about, the foot and, on
// phones, the places at the bottom.
import { useTranslations } from 'next-intl';
import type { ReactNode, Ref } from 'react';
import { KeepSubscription } from '../notifications/KeepSubscription';
import { Footer } from './Footer';
import { Header } from './Header';
import type { Place } from './places';
import styles from './Shell.module.css';
import { Tabs } from './Tabs';

interface Props {
  current?: Place;
  /** The screen fills the window and scrolls inside, like a map. */
  fill?: boolean;
  /** Without the bar at the bottom of a phone: a form has its own button there. */
  tabs?: boolean;
  /** What the screen scrolls and reads out when it changes on its own. */
  ref?: Ref<HTMLElement>;
  children: ReactNode;
}

export function Shell({ current, fill = false, tabs = true, ref, children }: Props) {
  const t = useTranslations('shell');
  // A screen of the application that already fills the phone has nothing below.
  const footless = fill && process.env.BUILD_TARGET === 'static';

  return (
    <div className={styles.shell}>
      <KeepSubscription />
      <a href="#content" className={styles.skip}>
        {t('toContent')}
      </a>
      <Header current={current} />
      <main
        id="content"
        ref={ref}
        className={[styles.main, fill && styles.fill].filter(Boolean).join(' ')}
        tabIndex={-1}
      >
        {children}
      </main>
      {!footless && <Footer />}
      {tabs && (
        <div className={styles.tabs}>
          <Tabs current={current} />
        </div>
      )}
    </div>
  );
}
