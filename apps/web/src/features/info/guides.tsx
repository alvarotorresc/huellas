// The guides, which are written in `messages/es.reading.json` as sections made of a
// few kinds of blocks. This reads them and draws them.
import {
  Clock,
  HandHeart,
  HouseLine,
  Info,
  MagnifyingGlass,
  Printer,
  ShieldWarning,
} from '@phosphor-icons/react/dist/ssr';
import { useMessages, useTranslations } from 'next-intl';
import { ButtonLink } from '../../ui/Button';
import { MoneyNotice, Notice } from '../../ui/Notice';
import { useRoutes } from '../shell/routes';
import type { Guide } from '../shell/routes';
import { EXAMPLES } from './examples';
import styles from './Guide.module.css';
import { PLAIN, useRich } from './rich';

/** One of these, each with its own shape. */
interface Block {
  text?: string;
  list?: string[];
  steps?: string[];
  pairs?: { term: string; text: string }[];
  note?: string;
  /** The one sentence about money. */
  money?: boolean;
  /** A button to where the guide leads. */
  go?: 'lost' | 'found' | 'panel';
}

interface Section {
  id: string;
  title: string;
  blocks: Block[];
}

export const GUIDE_LOOKS = {
  'first-hour': { icon: Clock, tone: 'coral', photo: EXAMPLES.misi },
  found: { icon: HandHeart, tone: 'blue', photo: EXAMPLES.tobyFound },
  scams: { icon: ShieldWarning, tone: 'ruby', photo: EXAMPLES.nala },
  posters: { icon: Printer, tone: 'coral', photo: EXAMPLES.tobyFace },
  shelters: { icon: HouseLine, tone: 'coral', photo: EXAMPLES.tobyHome },
} as const;

export const useGuideSections = (guide: Guide) => useMessages().guides[guide].sections as Section[];

type Key = Parameters<ReturnType<typeof useTranslations<'guides'>>>[0];

/** Where each text of a guide is, in the order in which it is read. */
function pathsOf(guide: Guide, sections: Section[]): Key[] {
  return sections.flatMap((section, s) => {
    const at = `${guide}.sections.${s}`;
    return [
      `${at}.title`,
      ...section.blocks.flatMap((block, b) => {
        const here = `${at}.blocks.${b}`;
        return [
          ...(block.text ? [`${here}.text`] : []),
          ...(block.note ? [`${here}.note`] : []),
          ...(block.list ?? []).map((_, i) => `${here}.list.${i}`),
          ...(block.steps ?? []).map((_, i) => `${here}.steps.${i}`),
          ...(block.pairs ?? []).flatMap((_, i) => [
            `${here}.pairs.${i}.term`,
            `${here}.pairs.${i}.text`,
          ]),
        ];
      }),
    ];
  }) as Key[];
}

/** Every word of the guides, for the search. */
export function useGuideWords(): (guide: Guide) => string {
  const t = useTranslations('guides');
  const { guides } = useMessages();

  return (guide) =>
    pathsOf(guide, guides[guide].sections as Section[])
      .map((path) => t.markup(path, PLAIN))
      .join(' ');
}

export function GuideBody({ guide }: { guide: Guide }) {
  const t = useTranslations('guides');
  const rich = useRich();
  const sections = useGuideSections(guide);
  const say = (path: string) => t.rich(path as Key, rich);

  return sections.map((section, s) => (
    <section key={section.id} id={section.id}>
      <h2>{section.title}</h2>
      {section.blocks.map((block, b) => {
        const at = `${guide}.sections.${s}.blocks.${b}`;
        if (block.money) return <MoneyNotice key={at} />;
        if (block.go) return <Go key={at} to={block.go} />;
        if (block.list) {
          return (
            <ul key={at} className={styles.list}>
              {block.list.map((item, i) => (
                <li key={item}>{say(`${at}.list.${i}`)}</li>
              ))}
            </ul>
          );
        }
        if (block.steps) {
          return (
            <ol key={at} className={styles.list}>
              {block.steps.map((item, i) => (
                <li key={item}>{say(`${at}.steps.${i}`)}</li>
              ))}
            </ol>
          );
        }
        if (block.pairs) {
          return (
            <dl key={at} className={styles.pairs}>
              {block.pairs.map(({ term }, i) => (
                <div key={term}>
                  <dt>{say(`${at}.pairs.${i}.term`)}</dt>
                  <dd>{say(`${at}.pairs.${i}.text`)}</dd>
                </div>
              ))}
            </dl>
          );
        }
        if (block.note) {
          return (
            <Notice key={at} icon={Info} tone="amber">
              <p>{say(`${at}.note`)}</p>
            </Notice>
          );
        }
        return <p key={at}>{say(`${at}.text`)}</p>;
      })}
    </section>
  ));
}

function Go({ to }: { to: NonNullable<Block['go']> }) {
  const t = useTranslations('guides');
  const shell = useTranslations('shell');
  const routes = useRoutes();
  const href = { lost: routes.lost, found: routes.sighting, panel: routes.panel }[to];
  const Icon = { lost: MagnifyingGlass, found: HandHeart, panel: HouseLine }[to];

  return (
    <p>
      <ButtonLink inline href={href} icon={<Icon weight="bold" aria-hidden="true" />}>
        {to === 'panel' ? t('joining') : shell(`happened.${to}`)}
      </ButtonLink>
    </p>
  );
}
