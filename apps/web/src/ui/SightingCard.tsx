import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { Photo } from './Photo';
import type { PhotoSource } from './Photo';
import styles from './SightingCard.module.css';
import { StatusTag } from './StatusTag';

interface Props {
  place: string;
  time: string;
  /** What the owner has said about it so far. */
  status: 'pending' | 'accepted' | 'rejected' | 'unsure';
  /** Missing when there was nothing to compare. */
  score?: number | null;
  photo: PhotoSource;
  href?: string;
  onSelect?: () => void;
  'data-show'?: 'pressed' | 'focus';
}

export function SightingCard({
  place,
  time,
  status,
  score,
  photo,
  href,
  onSelect,
  ...rest
}: Props) {
  const t = useTranslations('match');
  const content = (
    <>
      <Photo {...photo} alt="" className={styles.photo} />
      <span className={styles.text}>
        <span className={styles.place}>{place}</span>
        <span className={styles.time}>{time}</span>
        <span className={styles.state}>
          <StatusTag status={status} />
          {score != null && (
            <>
              <span aria-hidden="true">{score} %</span>
              <span className="visually-hidden">{t('score', { score })}</span>
            </>
          )}
        </span>
      </span>
    </>
  );

  return href ? (
    <Link href={href} className={styles.card} data-show={rest['data-show']}>
      {content}
    </Link>
  ) : (
    <button type="button" className={styles.card} data-show={rest['data-show']} onClick={onSelect}>
      {content}
    </button>
  );
}
