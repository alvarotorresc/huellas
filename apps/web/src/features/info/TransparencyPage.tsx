import { appConfig } from '@huellas/shared';
import { GithubLogo } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { ButtonLink } from '../../ui/Button';
import { TRANSPARENCY_PARTS } from '../shell/routes';
import { Shell } from '../shell/Shell';
import styles from './Info.module.css';

export function TransparencyPage() {
  const t = useTranslations('transparency');
  const brand = appConfig.displayName;

  return (
    <Shell current="transparency">
      <article className={styles.page}>
        <header className={styles.entry}>
          <h1>{t('title')}</h1>
          <p>{t('lead', { brand })}</p>
        </header>
        {TRANSPARENCY_PARTS.map((part) => (
          <section key={part} id={part} className={styles.part}>
            <h2>{t(`parts.${part}.title`)}</h2>
            <p>{t(`parts.${part}.text`, { brand })}</p>
            {part === 'code' && (
              <ButtonLink
                inline
                variant="secondary"
                href={appConfig.sourceUrl}
                target="_blank"
                rel="noreferrer noopener"
                icon={<GithubLogo weight="bold" aria-hidden="true" />}
              >
                {t('source')}
              </ButtonLink>
            )}
          </section>
        ))}
      </article>
    </Shell>
  );
}
