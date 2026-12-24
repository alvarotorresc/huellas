// What any serious web says about itself. The words live in the messages, so this
// only lays them out. While nobody has reviewed them they say they are a draft.
import { appConfig } from '@huellas/shared';
import { useMessages, useTranslations } from 'next-intl';
import { ReportFrame } from '../report/ReportView';
import { Sources } from '../shell/Sources';
import styles from './Legal.module.css';

export type LegalDocument = 'about' | 'privacy' | 'terms';

interface Section {
  title: string;
  text: string[];
  items?: string[];
}

const branded = (text: string) => text.replaceAll('{brand}', appConfig.displayName);

export function LegalPage({ document }: { document: LegalDocument }) {
  const t = useTranslations('legal');
  const { legal } = useMessages();
  const { sections } = legal[document] as { sections: Section[] };

  return (
    <ReportFrame>
      <article className={styles.page}>
        <h1>{t(`${document}.title`, { brand: appConfig.displayName })}</h1>
        {document !== 'about' && <p className={styles.draft}>{t('draft')}</p>}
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
      <Sources />
    </ReportFrame>
  );
}
