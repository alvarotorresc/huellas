// The help: what somebody writes about what has happened to them, the guides and the
// questions people ask.
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { WEB_URL } from '../../api/config';
import { Photo } from '../../ui/Photo';
import { Questions } from '../../ui/Questions';
import { Section } from '../../ui/Section';
import { GUIDES, useRoutes } from '../shell/routes';
import { Shell } from '../shell/Shell';
import { GUIDE_LOOKS, useGuideWords } from './guides';
import styles from './Help.module.css';
import { HelpSearch } from './HelpSearch';
import { JsonLd } from './JsonLd';
import { ALL_QUESTIONS, MoneyHighlight, TOPICS, useQuestions } from './questions';
import type { QuestionKey } from './questions';
import { PLAIN } from './rich';
import type { Entry } from './search';

export function HelpPage() {
  const t = useTranslations('help');
  const guides = useTranslations('guides');
  const routes = useRoutes();
  const entries = useEntries();
  const [first, ...others] = GUIDES;

  return (
    <Shell current="help">
      <HelpSearch entries={entries}>
        <Section className={styles.guidesPart} labelledBy="guides-title">
          <h2 id="guides-title">{t('guidesTitle')}</h2>
          <div className={styles.guides}>
            <Link href={routes.guide(first)} className={styles.first}>
              <Photo {...GUIDE_LOOKS[first].photo} alt="" className={styles.photo} priority />
              <b>{t(`guides.${first}.title`)}</b>
              <span>{t(`guides.${first}.lead`)}</span>
              <small>
                {guides('minutes', { count: guides.raw(`${first}.minutes`) as number })}
              </small>
            </Link>
            <ul>
              {others.map((guide) => {
                const { icon: Icon, tone } = GUIDE_LOOKS[guide];
                return (
                  <li key={guide}>
                    <Link href={routes.guide(guide)}>
                      <span data-tone={tone}>
                        <Icon weight="bold" aria-hidden="true" />
                      </span>
                      <span>
                        <b>{t(`guides.${guide}.title`)}</b>
                        <span>{t(`guides.${guide}.lead`)}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </Section>
        <Section labelledBy="questions-title">
          <h2 id="questions-title">{t('questionsTitle')}</h2>
          <div className={styles.money}>
            <MoneyHighlight />
          </div>
          <div className={styles.topics}>
            {TOPICS.map(({ key, icon: Icon, tone, questions }) => (
              <div key={key} data-tone={tone}>
                <h3>
                  <Icon weight="bold" aria-hidden="true" />
                  {t(`topics.${key}`)}
                </h3>
                <Topic questions={questions} />
              </div>
            ))}
          </div>
        </Section>
      </HelpSearch>
      <HelpData entries={entries} />
    </Shell>
  );
}

function Topic({ questions }: { questions: readonly QuestionKey[] }) {
  return <Questions items={useQuestions(questions)} />;
}

/** All there is to find. */
function useEntries(): Entry[] {
  const t = useTranslations('help');
  const questions = useTranslations('questions');
  const guides = useTranslations('guides');
  const routes = useRoutes();
  const words = useGuideWords();

  return [
    ...GUIDES.map((guide) => ({
      kind: 'guide' as const,
      title: t(`guides.${guide}.title`),
      text: t(`guides.${guide}.lead`),
      href: routes.guide(guide),
      keywords: guides(`${guide}.keywords`),
      body: words(guide),
    })),
    ...ALL_QUESTIONS.map((key) => ({
      kind: 'question' as const,
      title: questions(`${key}.question`),
      text: questions.markup(`${key}.answer`, PLAIN),
    })),
  ];
}

function HelpData({ entries }: { entries: readonly Entry[] }) {
  const locale = useLocale();
  const routes = useRoutes();

  return (
    <JsonLd
      data={{
        '@type': 'FAQPage',
        inLanguage: locale,
        url: `${WEB_URL}${routes.help}`,
        mainEntity: entries
          .filter(({ kind }) => kind === 'question')
          .map(({ title, text }) => ({
            '@type': 'Question',
            name: title,
            acceptedAnswer: { '@type': 'Answer', text },
          })),
      }}
    />
  );
}
