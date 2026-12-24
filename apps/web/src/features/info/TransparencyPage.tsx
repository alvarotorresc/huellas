// Who does this, what it costs and what it keeps. Only what is so today: what does not
// exist yet is said not to exist.
import { appConfig } from '@huellas/shared';
import { Bell, Code, GithubLogo, HouseLine, ShareNetwork } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { ButtonLink } from '../../ui/Button';
import { MoneyNotice } from '../../ui/Notice';
import { TRANSPARENCY_PARTS } from '../shell/routes';
import { Shell } from '../shell/Shell';
import { useRich } from './rich';
import styles from './Transparency.module.css';

const WAYS_TO_HELP = [
  { key: 'zone', icon: Bell, tone: 'amber' },
  { key: 'share', icon: ShareNetwork, tone: 'coral' },
  { key: 'shelter', icon: HouseLine, tone: 'coral' },
  { key: 'code', icon: Code, tone: 'coral' },
] as const;

export function TransparencyPage() {
  const t = useTranslations('transparency');
  const brand = appConfig.displayName;
  const summary = t.raw('summary') as { title: string; text: string }[];
  const contents = (
    <ol>
      {TRANSPARENCY_PARTS.map((part) => (
        <li key={part}>
          <a href={`#${part}`}>{t(`parts.${part}.title`)}</a>
        </li>
      ))}
    </ol>
  );

  return (
    <Shell current="transparency">
      <div className={styles.page}>
        <nav className={styles.contents} aria-labelledby="contents-title">
          <h2 id="contents-title">{t('contents')}</h2>
          {contents}
        </nav>
        <article className={styles.article}>
          <header>
            <h1>{t('title')}</h1>
            <p>{t('lead', { brand })}</p>
          </header>
          <ul className={styles.summary}>
            {summary.map(({ title, text }) => (
              <li key={title}>
                <b>{title}</b>
                <span>{text}</span>
              </li>
            ))}
          </ul>
          <nav className={styles.jumps} aria-label={t('contents')}>
            {contents}
          </nav>
          {TRANSPARENCY_PARTS.map((part) => (
            <section key={part} id={part}>
              <h2>{t(`parts.${part}.title`)}</h2>
              <Part part={part} />
            </section>
          ))}
        </article>
      </div>
    </Shell>
  );
}

function Part({ part }: { part: (typeof TRANSPARENCY_PARTS)[number] }) {
  const t = useTranslations('transparency');
  const rich = useRich();

  if (part === 'taking-part') {
    return (
      <ul className={styles.ways}>
        {WAYS_TO_HELP.map(({ key, icon: Icon, tone }) => (
          <li key={key} data-tone={tone}>
            <Icon weight="bold" aria-hidden="true" />
            <p>{t.rich(`parts.taking-part.items.${key}`, rich)}</p>
          </li>
        ))}
      </ul>
    );
  }

  const paragraphs = (t.raw(`parts.${part}.text`) as string[]).map((text) => (
    <p key={text}>{text.replaceAll('{brand}', appConfig.displayName)}</p>
  ));
  switch (part) {
    case 'cost':
      return (
        <>
          {paragraphs}
          <Table
            head={t.raw('parts.cost.head') as string[]}
            rows={t.raw('parts.cost.rows') as string[][]}
          />
          <p>{t('parts.cost.after')}</p>
        </>
      );
    case 'money':
      return (
        <>
          {paragraphs}
          <MoneyNotice />
        </>
      );
    case 'data':
      return (
        <>
          {paragraphs}
          <Table
            head={t.raw('parts.data.head') as string[]}
            rows={t.raw('parts.data.rows') as string[][]}
          />
          <p>{t('parts.data.after')}</p>
          <p>{t('parts.data.erasing')}</p>
          <p className={styles.minor}>{t.rich('parts.data.review', rich)}</p>
        </>
      );
    case 'code':
      return (
        <>
          {paragraphs}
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
        </>
      );
    default:
      return paragraphs;
  }
}

/** On a phone each row is a box of its own, and every cell says what it is about. */
function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className={styles.table} data-columns={head.length}>
      <table>
        <thead>
          <tr>
            {head.map((name) => (
              <th key={name} scope="col">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, ...cells]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              {cells.map((cell, index) => (
                <td key={head[index + 1]} data-title={`${head[index + 1]}: `}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
