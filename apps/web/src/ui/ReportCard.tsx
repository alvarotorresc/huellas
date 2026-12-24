import { Cat, Dog } from '@phosphor-icons/react/dist/ssr';
import type { Sex, Species } from '@huellas/shared';
import Link from 'next/link';
import { Photo } from './Photo';
import type { PhotoSource } from './Photo';
import styles from './ReportCard.module.css';
import { Skeleton } from './Skeleton';
import { StatusTag } from './StatusTag';
import type { Status } from './StatusTag';

interface Props {
  status: Status;
  sex?: Sex | null;
  name: string;
  description: string;
  /** A district and a distance in ranges, never an address. */
  place: string;
  time: string;
  /** Without one, the silhouette of its species holds its place. */
  photo?: PhotoSource;
  species?: Species;
  /** Among the first in sight: its photo is not left for later. */
  priority?: boolean;
  href?: string;
  onSelect?: () => void;
  'data-show'?: 'pressed' | 'focus';
}

/** An announcement in a list. The whole card is one control. */
export function ReportCard({ status, sex, name, description, place, time, photo, ...rest }: Props) {
  const { href, onSelect, species, priority, 'data-show': show } = rest;
  const Silhouette = species === 'CAT' ? Cat : Dog;
  const content = (
    <>
      {photo ? (
        <Photo {...photo} alt="" className={styles.photo} priority={priority} />
      ) : (
        <span className={`${styles.photo} ${styles.unpictured}`}>
          <Silhouette weight="fill" aria-hidden="true" />
        </span>
      )}
      <span className={styles.text}>
        <StatusTag status={status} sex={sex} />
        <span className={styles.name}>{name}</span>
        <span className={styles.description}>{description}</span>
        <span className={styles.where}>{place}</span>
        <span className={styles.where}>{time}</span>
      </span>
    </>
  );

  return href ? (
    <Link href={href} className={styles.card} data-show={show}>
      {content}
    </Link>
  ) : (
    <button type="button" className={styles.card} data-show={show} onClick={onSelect}>
      {content}
    </button>
  );
}

export function ReportCardSkeleton() {
  return (
    <div className={styles.card} aria-hidden="true">
      <Skeleton className={styles.photo} />
      <span className={styles.text}>
        <Skeleton width={96} height={27} />
        <Skeleton width={130} height={22} />
        <Skeleton height={16} />
      </span>
    </div>
  );
}
