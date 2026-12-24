// The screens the links of the emails open. Whoever arrives may not know this
// web: its name comes first, the salmon block says what happened, one of the
// pack stands on its edge and what can be done sits below, under the thumb.
import { appConfig } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode, Ref } from 'react';
import { Block } from '../../ui/Block';
import { Wordmark } from '../../ui/brand/Wordmark';
import { PackCharacter } from '../../ui/pack/PackCharacter';
import type { PackMood } from '../../ui/pack/PackCharacter';
import type { PackCharacterName } from '../../ui/pack/drawings';
import styles from './LinkScreen.module.css';
import { useRoutes } from './routes';

/** The way home on a phone; wider screens have it in the frame. */
export function BrandLink() {
  const t = useTranslations('shell');
  const routes = useRoutes();

  return (
    <Link
      href={routes.home}
      className={styles.brand}
      aria-label={t('homeLink', { brand: appConfig.displayName })}
    >
      <Wordmark />
    </Link>
  );
}

export interface CastMember {
  character: PackCharacterName;
  mood?: PackMood;
  look?: readonly [number, number];
}

interface Props {
  title: string;
  titleRef?: Ref<HTMLHeadingElement>;
  /** What the block says under the title. */
  children?: ReactNode;
  /** A real photo of the animal in question. */
  photo?: ReactNode;
  /** Never on a failure, nor where an animal has not come back. */
  cast?: readonly CastMember[];
  /** What can be done, below the block. */
  actions?: ReactNode;
}

export function LinkScreen({ title, titleRef, children, photo, cast = [], actions }: Props) {
  return (
    <>
      <Block className={styles.stage}>
        <BrandLink />
        <div className={styles.words}>
          <h1 ref={titleRef} tabIndex={-1}>
            {title}
          </h1>
          {children}
        </div>
        {photo && <div className={styles.photo}>{photo}</div>}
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
      </Block>
      {actions && <div className={styles.actions}>{actions}</div>}
    </>
  );
}
