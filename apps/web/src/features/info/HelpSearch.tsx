'use client';

// The field of the help and what it finds. While nothing is asked, what is below it
// stays as the server drew it.
import { MagnifyingGlass } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useDeferredValue, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Button } from '../../ui/Button';
import { PackCharacter } from '../../ui/pack/PackCharacter';
import styles from './Help.module.css';
import { saysSomething, search } from './search';
import type { Entry } from './search';

interface Props {
  entries: readonly Entry[];
  children: ReactNode;
}

export function HelpSearch({ entries, children }: Props) {
  const t = useTranslations('help');
  const fieldRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const query = useDeferredValue(text.trim());
  const ignored = t('search.ignored');
  const asked = saysSomething(query, ignored);
  const found = asked ? search(entries, query, ignored) : [];

  // Whatever was typed before the scripts arrived counts too.
  useEffect(() => {
    if (fieldRef.current?.value) setText(fieldRef.current.value);
  }, []);

  const write = (next: string) => {
    if (fieldRef.current) fieldRef.current.value = next;
    setText(next);
    fieldRef.current?.focus();
  };

  return (
    <>
      <div className={styles.entry} data-surface="warm">
        <h1>{t('title')}</h1>
        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            // The keyboard of a phone covers what has been found.
            fieldRef.current?.blur();
          }}
        >
          <label htmlFor="help-search">{t('search.label')}</label>
          <span className={styles.field}>
            <MagnifyingGlass weight="bold" aria-hidden="true" />
            <input
              ref={fieldRef}
              id="help-search"
              type="search"
              autoComplete="off"
              enterKeyHint="search"
              placeholder={t('search.placeholder')}
              onChange={(event) => setText(event.target.value)}
            />
          </span>
        </form>
        <p className="visually-hidden" role="status">
          {asked && t('search.count', { count: found.length })}
        </p>
      </div>
      {asked && (
        <section className={styles.results} aria-labelledby="results-title">
          {found.length > 0 ? (
            <>
              <h2 id="results-title">
                {t('search.results', { count: found.length, text: query })}
              </h2>
              <ul>
                {found.map((entry) => (
                  <li key={entry.title}>
                    <Result entry={entry} />
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <div className={styles.none}>
              <span className={styles.pet}>
                <PackCharacter character="mongrel" mood="attentive" look={[0, -0.5]} />
              </span>
              <h2 id="results-title">{t('search.none', { text: query })}</h2>
              <p>{t('search.noneHint')}</p>
              <Button inline variant="secondary" onClick={() => write('')}>
                {t('search.clear')}
              </Button>
            </div>
          )}
        </section>
      )}
      <div hidden={asked}>{children}</div>
    </>
  );
}

function Result({ entry: { kind, title, text, href } }: { entry: Entry }) {
  const t = useTranslations('help.search');
  const inside = (
    <>
      <small>{t(kind)}</small>
      <b>{title}</b>
      <span>{text}</span>
    </>
  );

  return href ? (
    <Link href={href} className={styles.result}>
      {inside}
    </Link>
  ) : (
    <div className={styles.result}>{inside}</div>
  );
}
