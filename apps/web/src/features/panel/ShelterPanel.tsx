'use client';

// Dense and in order: what is waiting is counted in the menu, and each part of the
// panel is told apart by the address.
import {
  ArrowsLeftRight,
  Dog,
  HouseLine,
  IdentificationCard,
  Users,
  UsersThree,
} from '@phosphor-icons/react/dist/ssr';
import type {
  MemberInvitation,
  ShelterAnimal,
  ShelterSighting,
  ShelterTransfer,
} from '@huellas/shared';
import { appConfig } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback } from 'react';
import { intakes, shelterAnimals, shelterProfile, shelterTransfers } from '../../api/panel';
import { Wordmark } from '../../ui/brand/Wordmark';
import { PackCharacter } from '../../ui/pack/PackCharacter';
import { ErrorState, LoadingList } from '../../ui/States';
import { useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';
import { Adoptions } from './Adoptions';
import { Intakes } from './Intakes';
import { Invitations } from './Invitations';
import { Members } from './Members';
import { Owners, waitingOwners } from './Owners';
import styles from './Panel.module.css';
import { Profile } from './Profile';
import { Transfers } from './Transfers';

export const TABS = ['intakes', 'owners', 'adoptions', 'transfers', 'members', 'profile'] as const;
export type Tab = (typeof TABS)[number];

const ICONS = {
  intakes: Dog,
  owners: Users,
  adoptions: HouseLine,
  transfers: ArrowsLeftRight,
  members: UsersThree,
  profile: IdentificationCard,
} as const;

/** What every part of the panel works on. */
export interface PanelData {
  intakes: ShelterSighting[];
  transfers: ShelterTransfer[];
  animals: ShelterAnimal[];
}

interface Props {
  shelterId: string;
  shelters: { id: string; name: string }[];
  /** Other shelters that invited this address. */
  invited: MemberInvitation[];
  onJoined: (shelterId: string) => void;
}

export function ShelterPanel({ shelterId, shelters, invited, onJoined }: Props) {
  const t = useTranslations('panel');
  const routes = useRoutes();
  const errorText = useErrorText();
  const params = useSearchParams();
  const tab = TABS.find((each) => each === params.get('tab')) ?? 'intakes';
  const profileLoad = useCallback(
    (signal: AbortSignal) => shelterProfile(shelterId, signal),
    [shelterId],
  );
  const profile = useLoad(profileLoad);
  const operating = profile.data?.status === 'ACTIVE' && profile.data.verification === 'APPROVED';
  const workLoad = useCallback(
    async (signal: AbortSignal): Promise<PanelData> => {
      const [sightings, transfers, animals] = await Promise.all([
        intakes(shelterId, signal),
        shelterTransfers(shelterId, signal),
        shelterAnimals(shelterId, signal),
      ]);
      return { intakes: sightings, transfers, animals };
    },
    [shelterId],
  );
  const work = useLoad(operating ? workLoad : null);

  const at = (query = '') =>
    `${routes.panel}?tab=${tab}${shelters.length > 1 ? `&shelter=${shelterId}` : ''}${query}`;
  const to = (next: Tab) =>
    `${routes.panel}?tab=${next}${shelters.length > 1 ? `&shelter=${shelterId}` : ''}`;

  const counts: Partial<Record<Tab, number>> = work.data
    ? {
        intakes: work.data.intakes.filter((each) => isHere(each)).length,
        owners: waitingOwners(work.data.intakes).length,
        adoptions: work.data.animals.filter((each) => each.status.startsWith('ADOPTION_')).length,
        transfers: work.data.transfers.filter((each) => each.status === 'REQUESTED').length,
      }
    : {};

  const props = work.data && {
    shelterId,
    data: work.data,
    reload: work.reload,
    set: work.set,
    at,
  };

  let body;
  if (profile.error !== undefined && !profile.data) {
    body = (
      <ErrorState
        title={t('failed')}
        body={errorText(profile.error)}
        retryLabel={t('retry')}
        onRetry={profile.reload}
      />
    );
  } else if (!profile.data) {
    body = <LoadingList message={t('loading')} count={3} />;
  } else if (!operating) {
    body = (
      <div className={styles.section}>
        <h1>{t(profile.data.status === 'FROZEN' ? 'frozenTitle' : 'revokedTitle')}</h1>
        <p>{t(profile.data.status === 'FROZEN' ? 'frozen' : 'revoked')}</p>
      </div>
    );
  } else if (tab === 'members') {
    body = <Members shelterId={shelterId} />;
  } else if (tab === 'profile') {
    body = <Profile shelter={profile.data} onSaved={profile.set} />;
  } else if (work.error !== undefined && !work.data) {
    body = (
      <ErrorState
        title={t('failed')}
        body={errorText(work.error)}
        retryLabel={t('retry')}
        onRetry={work.reload}
      />
    );
  } else if (!props) {
    body = <LoadingList message={t('loading')} count={3} />;
  } else if (tab === 'owners') {
    body = <Owners {...props} />;
  } else if (tab === 'transfers') {
    body = <Transfers {...props} shelter={profile.data} />;
  } else if (tab === 'adoptions') {
    body = <Adoptions {...props} />;
  } else {
    body = <Intakes {...props} shelter={profile.data} />;
  }

  return (
    <div className={styles.frame}>
      <a href="#content" className={styles.skip}>
        {t('toContent')}
      </a>
      <header className={styles.side}>
        <Link
          href={routes.home}
          className={styles.brand}
          aria-label={t('homeLink', { brand: appConfig.displayName })}
        >
          <Wordmark />
        </Link>
        <nav className={styles.menu} aria-label={t('menu')}>
          {TABS.map((each) => {
            const Icon = ICONS[each];
            return (
              <Link key={each} href={to(each)} aria-current={each === tab ? 'page' : undefined}>
                <Icon weight={each === tab ? 'fill' : 'bold'} aria-hidden="true" />
                <span>{t(`tabs.${each}`)}</span>
                {counts[each] ? <b>{counts[each]}</b> : null}
              </Link>
            );
          })}
        </nav>
        <div className={styles.who}>
          <p>
            <strong>{profile.data?.name ?? shelters.find((s) => s.id === shelterId)?.name}</strong>
          </p>
          {shelters.length > 1 &&
            shelters
              .filter((each) => each.id !== shelterId)
              .map((each) => (
                <Link key={each.id} href={`${routes.panel}?shelter=${each.id}`}>
                  {t('switchTo', { name: each.name })}
                </Link>
              ))}
          <Link href={routes.shelter(shelterId)} data-wide>
            {t('publicPage')}
          </Link>
          <div className={styles.cat} aria-hidden="true">
            <PackCharacter character="loafcat" />
          </div>
        </div>
      </header>
      <main id="content" className={styles.main} tabIndex={-1}>
        {invited.length > 0 && (
          <div className={styles.invitations}>
            <Invitations invited={invited} onJoined={onJoined} />
          </div>
        )}
        {body}
      </main>
    </div>
  );
}

/** Still with the shelter, and still looking for somebody. */
export const isHere = (intake: Pick<ShelterSighting, 'status'>): boolean =>
  intake.status === 'ACTIVE' || intake.status === 'CONFIRMED';
