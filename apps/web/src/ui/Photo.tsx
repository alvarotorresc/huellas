'use client';

import { EyeSlash, ImageBroken } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import styles from './Photo.module.css';
import { focalPosition } from './focal';
import type { Focal } from './focal';

export interface PhotoSource {
  src: string;
  /** Where the face is, as fractions of the picture. */
  focal?: Focal;
  /** Hard to see: drawn blurred. `SensitivePhoto` is what lets the reader ask. */
  sensitive?: boolean;
}

interface Props extends PhotoSource {
  alt: string;
  className?: string;
  /** Loads at once instead of when it gets near the screen. */
  priority?: boolean;
}

/** A photo of an animal: never tinted, nothing on the face, cropped around it. */
function Frame({ src, alt, focal, sensitive = false, className, priority = false }: Props) {
  const t = useTranslations('photo');
  const [failed, setFailed] = useState(false);
  // An error that happened before the page was interactive is only visible here.
  const check = (image: HTMLImageElement | null) => {
    if (image?.complete && image.naturalWidth === 0 && image.currentSrc) setFailed(true);
  };

  return (
    <span
      className={[styles.frame, sensitive && styles.sensitive, className].filter(Boolean).join(' ')}
    >
      {failed ? (
        <span
          className={styles.missing}
          role={alt ? 'img' : undefined}
          aria-label={alt || undefined}
        >
          <ImageBroken weight="bold" aria-hidden="true" />
          <span className="visually-hidden">{t('missing')}</span>
        </span>
      ) : (
        // The photos come from the API and both builds serve them as they are.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={check}
          className={styles.image}
          src={src}
          alt={alt}
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : undefined}
          decoding="async"
          draggable={false}
          style={focal && { objectPosition: focalPosition(focal) }}
          onError={() => setFailed(true)}
        />
      )}
      {sensitive && !failed && (
        <span className={styles.veil}>
          <EyeSlash weight="bold" aria-hidden="true" />
          <span className="visually-hidden">{t('sensitive')}</span>
        </span>
      )}
    </span>
  );
}

export function Photo(props: Props) {
  // A new source gets a new chance to load.
  return <Frame key={props.src} {...props} />;
}
