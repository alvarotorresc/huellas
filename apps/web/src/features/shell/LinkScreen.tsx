// The screens the links of the emails open. Whoever arrives may not know this web:
// under its name, somebody of the pack, what has happened and what can be done.
import type { ReactNode, Ref } from 'react';
import { PackCharacter } from '../../ui/pack/PackCharacter';
import type { PackMood } from '../../ui/pack/PackCharacter';
import type { PackCharacterName } from '../../ui/pack/drawings';
import styles from './LinkScreen.module.css';

export interface CastMember {
  character: PackCharacterName;
  mood?: PackMood;
  look?: readonly [number, number];
}

interface Props {
  title: string;
  titleRef?: Ref<HTMLHeadingElement>;
  /** What is said under the title. */
  children?: ReactNode;
  /** A real photo of the animal in question. */
  photo?: ReactNode;
  /** Never on a failure, nor where an animal has not come back. */
  cast?: readonly CastMember[];
  /** What can be done. */
  actions?: ReactNode;
}

export function LinkScreen({ title, titleRef, children, photo, cast = [], actions }: Props) {
  return (
    <div className={styles.screen} data-grave={cast.length === 0 || undefined}>
      {cast.length > 0 && (
        <div className={styles.cast} aria-hidden="true">
          {cast.map(({ character, mood, look }, index) => (
            <PackCharacter
              key={character}
              character={character}
              mood={mood}
              look={look}
              peek
              peekDelay={index * 120}
            />
          ))}
        </div>
      )}
      <div className={styles.words}>
        <h1 ref={titleRef} tabIndex={-1}>
          {title}
        </h1>
        {children}
      </div>
      {photo && <div className={styles.photo}>{photo}</div>}
      {actions && <div className={styles.actions}>{actions}</div>}
    </div>
  );
}
