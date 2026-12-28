import type { Locale } from '@levy/shared';
import { WARNING_TEXTS } from '@levy/shared';
import type { Icon } from '@phosphor-icons/react';
import { ShieldWarning } from '@phosphor-icons/react/dist/ssr';
import { useLocale } from 'next-intl';
import type { ReactNode } from 'react';
import { IconTile } from './IconTile';
import styles from './Notice.module.css';
import type { Tone } from './tone';

interface Props {
  icon: Icon;
  tone?: Tone;
  children: ReactNode;
}

/** Something to know, in the flow of the page. It is not an answer to an action. */
export function Notice({ icon: Glyph, tone = 'coral', children }: Props) {
  return (
    <div className={styles.notice} data-tone={tone}>
      <Glyph weight="bold" aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}

/** The only sentence about paying to get an animal back. Not for adoptions, which may have costs. */
export const useMoneyWarning = (): string => WARNING_TEXTS[useLocale() as Locale].SCAM_WARNING;

export function MoneyNotice({ children }: { children?: ReactNode }) {
  const warning = useMoneyWarning();

  return (
    <Notice icon={ShieldWarning} tone="ruby">
      <p>
        <strong>{warning}</strong>
      </p>
      {children}
    </Notice>
  );
}

/** What matters most among other things: always open, and one per page. */
export function Highlight({
  icon,
  title,
  children,
}: {
  icon: Icon;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className={styles.highlight} data-tone="ruby">
      <IconTile icon={icon} tone="ruby" />
      <div>
        <h3>{title}</h3>
        {children}
      </div>
    </section>
  );
}
