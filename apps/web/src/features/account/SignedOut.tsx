'use client';

// What somebody without a session finds in a page of their own: what it looks like
// inside, what it is good for and how it starts. The email comes last.
import type { Icon } from '@phosphor-icons/react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Card } from '../../ui/Card';
import { ExampleTag } from '../../ui/ExampleTag';
import { NumberedSteps } from '../../ui/NumberedSteps';
import { PageHead } from '../../ui/PageHead';
import type { Tone } from '../../ui/tone';
import { loadPending } from './pending';
import styles from './SignedOut.module.css';

interface Props {
  title: string;
  /** What the page is for. */
  lead: ReactNode;
  /** Drawn with the pieces of the page itself. */
  example: ReactNode;
  /** The example answers when it is touched. */
  lively?: boolean;
  gains: { title: string; items: readonly { icon: Icon; text: string; tone?: Tone }[] };
  steps: readonly string[];
  /** Whoever comes from an email, or half way through something, knows what it is. */
  returning?: boolean;
  /** Signing in, and what else there is to do. */
  children: ReactNode;
}

export function SignedOut({
  title,
  lead,
  example,
  lively = false,
  gains,
  steps,
  returning = false,
  children,
}: Props) {
  const t = useTranslations('signedOut');
  const startRef = useRef<HTMLDivElement>(null);
  // With a code on its way, what is wanted is the field to write it in.
  const [straight] = useState(() => returning || loadPending() !== null);

  useEffect(() => {
    if (straight) startRef.current?.scrollIntoView?.({ block: 'start' });
  }, [straight]);

  return (
    <>
      <PageHead title={title}>{lead}</PageHead>
      <div className={styles.page}>
        <a href="#start" className={styles.toStart}>
          {t('toStart')}
        </a>
        <section className={styles.example} aria-labelledby="example-title">
          <div className={styles.exampleHead}>
            <h2 id="example-title">{t('example')}</h2>
            <ExampleTag>{t(lively ? 'tagTry' : 'tag')}</ExampleTag>
          </div>
          {example}
        </section>
        <section className={styles.gains} aria-labelledby="gains-title">
          <h2 id="gains-title">{gains.title}</h2>
          <ul>
            {gains.items.map(({ icon: Glyph, text, tone = 'coral' }) => (
              <li key={text} data-tone={tone}>
                <Glyph weight="bold" aria-hidden="true" />
                <span>{text}</span>
              </li>
            ))}
          </ul>
        </section>
        <div id="start" ref={startRef} className={styles.start}>
          <Card className={styles.card}>
            <h2>{t('start')}</h2>
            <NumberedSteps steps={steps.map((step) => ({ title: step }))} />
            {children}
          </Card>
        </div>
      </div>
    </>
  );
}
