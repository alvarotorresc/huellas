// Publishing a loss needs an account, which the web does not have yet. It says so
// and offers what can already be done, instead of a button that leads nowhere.
import { Eye } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { Block, Question } from '../../ui/Block';
import { useRoutes } from '../shell/routes';
import { Shell } from '../shell/Shell';
import styles from './Lost.module.css';

export function LostView() {
  const t = useTranslations('lost');
  const routes = useRoutes();

  return (
    <Shell onBlock>
      <Block className={styles.block}>
        <Question title={t('title')}>{t('body')}</Question>
      </Block>
      <div className={styles.body}>
        <p>{t('meanwhile')}</p>
        <Link href={`${routes.explore}?type=seen`} className={styles.action}>
          <Eye weight="bold" aria-hidden="true" />
          {t('seeSightings')}
        </Link>
      </div>
    </Shell>
  );
}
