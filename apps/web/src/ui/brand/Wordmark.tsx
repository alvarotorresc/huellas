// The brand on a page. Both versions are in the document and the stylesheet shows the
// one of the theme, which is known before anything is painted: it never flashes in the
// other one, and its box is the same from the first moment.
import { appConfig } from '@huellas/shared';
import { ON_DARK, ON_DARK_SMALL, ON_LIGHT_SMALL } from './drawings';
import { Logo } from './Logo';
import styles from './Wordmark.module.css';

interface Props {
  /** `dark` is a ground that is dark in both themes, like the foot, and is larger there. */
  ground?: 'page' | 'dark';
}

/** `--logo-height` sizes it, from whatever it is in. */
export function Wordmark({ ground = 'page' }: Props) {
  return (
    <span
      className={styles.wordmark}
      data-ground={ground}
      role="img"
      aria-label={appConfig.displayName}
    >
      {ground === 'dark' ? (
        <Logo drawing={ON_DARK} />
      ) : (
        <>
          <span className={styles.light}>
            <Logo drawing={ON_LIGHT_SMALL} />
          </span>
          <span className={styles.dark}>
            <Logo drawing={ON_DARK_SMALL} />
          </span>
        </>
      )}
    </span>
  );
}
