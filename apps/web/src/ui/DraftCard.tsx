import { WarningCircle } from '@phosphor-icons/react/dist/ssr';
import styles from './DraftCard.module.css';
import { Photo } from './Photo';
import type { PhotoSource } from './Photo';

interface Props {
  photo: PhotoSource;
  title: string;
  note: string;
  /** It could not be sent. */
  failed?: boolean;
}

/** What is kept on this device and has not gone out yet. */
export function DraftCard({ photo, title, note, failed = false }: Props) {
  return (
    <div className={styles.card}>
      <Photo {...photo} alt="" className={styles.photo} />
      <div>
        <p className={styles.title}>{title}</p>
        <p className={failed ? styles.failed : styles.note}>
          {failed && <WarningCircle weight="bold" aria-hidden="true" />}
          {note}
        </p>
      </div>
    </div>
  );
}
