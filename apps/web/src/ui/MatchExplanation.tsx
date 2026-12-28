import { Check, Question, X } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import styles from './MatchExplanation.module.css';

interface Props {
  /** 0 to 100. A clue, never a prize: it does not count up or celebrate. */
  score: number;
  /** The whole chip number is the same. */
  sameChip?: boolean;
  agrees: string[];
  /** What differs, or what could not be compared. */
  doubts: string[];
  /** Who decides, when it is not the reader. */
  hint?: string;
}

export function MatchExplanation({ score, sameChip = false, agrees, doubts, hint }: Props) {
  const t = useTranslations('match');
  const level = score >= 80 ? 'high' : score >= 50 ? 'medium' : 'low';
  const Doubt = level === 'low' ? X : Question;

  return (
    <div className={styles.match} data-grave>
      <div className={styles.head}>
        <p className={styles.score}>
          <span aria-hidden="true">
            {score}
            <small>%</small>
          </span>
          <span className="visually-hidden">{t('score', { score })}</span>
        </p>
        <p className={styles.verdict}>
          {sameChip ? t('chip') : t(level)}
          <span>{hint ?? (sameChip ? t('chipHint') : t('hint'))}</span>
        </p>
      </div>
      <ul className={styles.list}>
        {agrees.map((text) => (
          <li key={text}>
            <Check weight="bold" aria-hidden="true" />
            <span>
              <span className="visually-hidden">{t('agrees')}: </span>
              {text}
            </span>
          </li>
        ))}
        {doubts.map((text) => (
          <li key={text} className={styles.doubt}>
            <Doubt weight="bold" aria-hidden="true" />
            <span>
              <span className="visually-hidden">{t('doubts')}: </span>
              {text}
            </span>
          </li>
        ))}
      </ul>
      {/* A chip is read, not judged by eye. */}
      {!sameChip && <p className={styles.guidance}>{t('guidance')}</p>}
    </div>
  );
}
