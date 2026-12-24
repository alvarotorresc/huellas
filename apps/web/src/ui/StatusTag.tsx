import {
  BellRinging,
  Check,
  Eye,
  HandHeart,
  HouseLine,
  MagnifyingGlass,
  Question,
  X,
} from '@phosphor-icons/react/dist/ssr';
import type { Sex } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import styles from './StatusTag.module.css';

export const STATUS_ICONS = {
  lost: MagnifyingGlass,
  seen: Eye,
  inCustody: HandHeart,
  home: HouseLine,
  adoption: HouseLine,
  pending: BellRinging,
  accepted: Check,
  rejected: X,
  unsure: Question,
} as const;

export type Status = keyof typeof STATUS_ICONS;

/** Colour, icon and word: the state never depends on the colour alone. */
export function StatusTag({ status, sex }: { status: Status; sex?: Sex | null }) {
  const t = useTranslations('status');
  const Icon = STATUS_ICONS[status];

  return (
    <span className={styles.tag} data-status={status}>
      <Icon weight="bold" aria-hidden="true" />
      {t(status, { sex: sex === 'FEMALE' ? 'female' : 'other' })}
    </span>
  );
}
