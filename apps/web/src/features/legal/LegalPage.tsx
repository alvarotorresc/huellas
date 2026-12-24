// What any serious web says about itself. The words live in the messages, so this
// only lays them out. While nobody has reviewed them they say they are a draft.
import { appConfig } from '@huellas/shared';
import { Info } from '@phosphor-icons/react/dist/ssr';
import { useMessages, useTranslations } from 'next-intl';
import { Notice, useMoneyWarning } from '../../ui/Notice';
import { Shell } from '../shell/Shell';
import styles from './Legal.module.css';

export type LegalDocument = 'about' | 'privacy' | 'terms';

interface Section {
  title: string;
  text: string[];
  items?: string[];
}

export function LegalPage({ document }: { document: LegalDocument }) {
  const t = useTranslations('legal');
  const { legal } = useMessages();
  const money = useMoneyWarning();
  const branded = (text: string) =>
    text.replaceAll('{brand}', appConfig.displayName).replaceAll('{money}', money);
  const { sections } = legal[document] as { sections: Section[] };

  return (
    <Shell>
      <article className={styles.page}>
        <header>
          <h1>{t(`${document}.title`, { brand: appConfig.displayName })}</h1>
          <p>{t(`leads.${document}`)}</p>
        </header>
        {document !== 'about' && (
          <Notice icon={Info} tone="amber">
            <p>{t('draft')}</p>
          </Notice>
        )}
        {sections.map((section) => (
          <section key={section.title}>
            <h2>{section.title}</h2>
            {section.text.map((paragraph) => (
              <p key={paragraph}>{branded(paragraph)}</p>
            ))}
            {section.items && (
              <ul>
                {section.items.map((item) => (
                  <li key={item}>{branded(item)}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </article>
    </Shell>
  );
}
