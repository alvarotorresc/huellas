// A form that goes one thing at a time, or a page with one thing to do. On a large
// screen the steps stay in sight on the left, the question is in the middle, and what
// helps to answer it, on the right. On a phone they follow one another.
import { Check } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode, Ref } from 'react';
import { TopBar } from '../../ui/Block';
import { StepDachshund } from '../../ui/pack/StepDachshund';
import styles from './FlowFrame.module.css';
import type { Place } from './places';
import { Shell } from './Shell';

export interface FlowSteps {
  /** The name of each step, in order. */
  names: readonly string[];
  /** The one on screen, from 1. Past the last one, only sending is left. */
  current: number;
  /** Goes back to a step that is done. Without it they are only shown. */
  onStep?: (step: number) => void;
}

interface FlowProps {
  /** The title of the page, which stays the same from the first step to the last. */
  title: string;
  lead?: string;
  steps?: FlowSteps;
  /** What helps to answer: how the report is looking and `FlowHelp`. */
  aside?: ReactNode;
  children: ReactNode;
  /** The part that changes with each step, whose title takes the focus. */
  ref?: Ref<HTMLDivElement>;
}

/**
 * Without a title it is an answer or a goodbye: one column, with no form around it.
 * `wide` gives it the whole page, and `tabs` the bar of a phone, while nothing is
 * being filled in.
 */
export function FlowFrame({
  title,
  ref,
  children,
  wide = false,
  tabs = false,
  current,
  ...flow
}: Omit<FlowProps, 'title'> & {
  title?: string;
  wide?: boolean;
  tabs?: boolean;
  current?: Place;
}) {
  return (
    <Shell tabs={tabs} current={current}>
      {title ? (
        <Flow title={title} ref={ref} {...flow}>
          {children}
        </Flow>
      ) : (
        <div className={styles.alone} data-wide={wide || undefined} ref={ref}>
          {children}
        </div>
      )}
    </Shell>
  );
}

/** The three columns of a form, without the page around them. */
export function Flow({ title, lead, steps, aside, children, ref }: FlowProps) {
  return (
    <div className={styles.flow}>
      <header className={styles.head}>
        <h1>{title}</h1>
        {lead && <p>{lead}</p>}
      </header>
      <div className={styles.columns}>
        <div className={styles.side}>{steps && <Steps {...steps} />}</div>
        <div className={styles.step} ref={ref}>
          {children}
        </div>
        <aside className={styles.aside}>{aside}</aside>
      </div>
    </div>
  );
}

function Steps({ names, current, onStep }: FlowSteps) {
  const t = useTranslations('flow');
  const last = current > names.length;

  return (
    <>
      <StepDachshund step={Math.min(current, names.length)} />
      <p className={styles.count}>
        {last ? t('last') : t('step', { step: current, total: names.length })}
      </p>
      <ol className={styles.steps} aria-label={t('steps')}>
        {names.map((name, index) => {
          const step = index + 1;
          const done = step < current;
          const content = (
            <>
              <span className={styles.number} aria-hidden="true">
                {done ? <Check weight="bold" /> : step}
              </span>
              <span>{name}</span>
              {done && <span className="visually-hidden">{t(onStep ? 'doneChange' : 'done')}</span>}
            </>
          );
          return (
            <li
              key={name}
              data-state={done ? 'done' : step === current ? 'now' : undefined}
              aria-current={step === current ? 'step' : undefined}
            >
              {done && onStep ? (
                <button type="button" onClick={() => onStep(step)}>
                  {content}
                </button>
              ) : (
                <div>{content}</div>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}

/** The question of a step: the way back, what is asked and why. */
export function StepHead({
  title,
  onBack,
  children,
}: {
  title: string;
  onBack?: () => void;
  children?: ReactNode;
}) {
  return (
    <div className={styles.question}>
      {onBack && <TopBar onBack={onBack} />}
      <h2>{title}</h2>
      {children && <p>{children}</p>}
    </div>
  );
}

/** A word of help beside a step, and where to read more. */
export function FlowHelp({
  title,
  children,
  more,
}: {
  title: string;
  children: ReactNode;
  more?: { label: string; href: string };
}) {
  return (
    <section className={styles.help}>
      <h2>{title}</h2>
      <p>{children}</p>
      {more && (
        <p>
          <Link href={more.href}>{more.label}</Link>
        </p>
      )}
    </section>
  );
}
