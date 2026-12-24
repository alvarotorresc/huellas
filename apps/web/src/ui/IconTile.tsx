import type { Icon } from '@phosphor-icons/react';
import styles from './IconTile.module.css';
import type { Tone } from './tone';

/** An icon on a tile of its colour, to guide the eye down a list of words. */
export function IconTile({ icon: Glyph, tone = 'coral' }: { icon: Icon; tone?: Tone }) {
  return (
    <span className={styles.tile} data-tone={tone}>
      <Glyph weight="bold" aria-hidden="true" />
    </span>
  );
}
