// What each colour of the map means, in a word and a sentence.
import { CaretDown } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { StatusTag } from '../../ui/StatusTag';
import styles from './Explore.module.css';

const MEANINGS = [
  { type: 'lost', status: 'lost' },
  { type: 'in_custody', status: 'inCustody' },
  { type: 'seen', status: 'seen' },
] as const;

/** Over the map it can be put away; without room for it, it goes with the filters. */
export function Legend({ className, open = false }: { className?: string; open?: boolean }) {
  const t = useTranslations('explore');

  return (
    <details className={[styles.legend, className].filter(Boolean).join(' ')} open={open}>
      <summary>
        {t('legend')}
        <CaretDown weight="bold" aria-hidden="true" />
      </summary>
      <ul>
        {MEANINGS.map(({ type, status }) => (
          <li key={type}>
            <StatusTag status={status} />
            <span>{t(`meaning.${type}`)}</span>
          </li>
        ))}
      </ul>
      <p>{t('approximate')}</p>
    </details>
  );
}
