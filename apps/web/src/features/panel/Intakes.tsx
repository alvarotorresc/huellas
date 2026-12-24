'use client';

// The animals taken in, one line each, with what each one is waiting for.
import type { Shelter, ShelterSighting } from '@huellas/shared';
import { Camera, Check, House, Plus, Tag, X } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { answerClaim, closeIntake, createShelterAnimal } from '../../api/panel';
import { Button } from '../../ui/Button';
import { Photo } from '../../ui/Photo';
import { Segmented } from '../../ui/Segmented';
import { StatusTag } from '../../ui/StatusTag';
import { useAnimalText, useWhen } from '../animal/describe';
import { headFirst } from '../animal/photo';
import { useErrorText } from '../shell/useErrorText';
import { AddIntakes } from './AddIntakes';
import { claimWaiting, MatchSummary } from './Owners';
import styles from './Panel.module.css';
import { isHere } from './ShelterPanel';
import type { PanelData } from './ShelterPanel';

const FILTERS = ['all', 'owner', 'chipless', 'closed'] as const;
type Filter = (typeof FILTERS)[number];

export interface PartProps {
  shelterId: string;
  data: PanelData;
  reload: () => void;
  set: (data: PanelData) => void;
  /** The address of this part, with more on the query. */
  at: (query?: string) => string;
}

export function shown(intakes: ShelterSighting[], filter: Filter): ShelterSighting[] {
  return intakes.filter((intake) => {
    if (filter === 'closed') return !isHere(intake);
    if (!isHere(intake)) return false;
    if (filter === 'owner') return (intake.matches?.length ?? 0) > 0;
    if (filter === 'chipless') return !intake.chipLast4;
    return true;
  });
}

export function Intakes({ shelter, ...props }: PartProps & { shelter: Shelter }) {
  const { data, at } = props;
  const t = useTranslations('panel');
  const router = useRouter();
  const params = useSearchParams();
  const [filter, setFilter] = useState<Filter>('all');
  const chosen = params.get('intake');

  if (params.has('add')) {
    return <AddIntakes {...props} shelter={shelter} />;
  }

  const list = shown(data.intakes, filter);
  const selected = list.find((intake) => intake.id === chosen);

  return (
    <div className={styles.section}>
      <header className={styles.head}>
        <h1>{t('tabs.intakes')}</h1>
        <Link href={at('&add=1')} className={styles.primary}>
          <Plus weight="bold" aria-hidden="true" />
          {t('add')}
        </Link>
      </header>
      <Segmented
        label={t('filter')}
        options={FILTERS.map((value) => ({ value, label: t(`filters.${value}`) }))}
        value={filter}
        onChange={setFilter}
      />
      {data.intakes.length === 0 ? (
        <p>{t('noIntakes')}</p>
      ) : list.length === 0 ? (
        <p>{t('noneInFilter')}</p>
      ) : (
        <div className={selected ? styles.split : undefined}>
          <div>
            <div className={styles.columns} aria-hidden="true">
              <span>{t('animal')}</span>
              <span>{t('taken')}</span>
              <span>{t('chipColumn')}</span>
              <span>{t('ownerColumn')}</span>
            </div>
            <ul className={styles.rows}>
              {list.map((intake) => (
                <li key={intake.id} data-selected={intake.id === chosen || undefined}>
                  <Row
                    intake={intake}
                    selected={intake.id === chosen}
                    onSelect={() =>
                      router.replace(at(intake.id === chosen ? '' : `&intake=${intake.id}`), {
                        scroll: false,
                      })
                    }
                  />
                  {intake.id === chosen && (
                    <div className={styles.inline}>
                      <Detail intake={intake} {...props} />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
          {selected && (
            <aside className={styles.aside} aria-label={t('detail')}>
              <Detail key={selected.id} intake={selected} {...props} />
            </aside>
          )}
        </div>
      )}
    </div>
  );
}

/** What the animal is waiting for, in a word and an icon. */
function OwnerBadge({ intake }: { intake: ShelterSighting }) {
  const t = useTranslations('panel');
  if (claimWaiting(intake)) {
    return (
      <span className={`${styles.badge} ${styles.waiting}`}>
        <Tag weight="bold" aria-hidden="true" />
        {t('claim.badge')}
      </span>
    );
  }
  if (intake.status === 'CONFIRMED') {
    return (
      <span className={`${styles.badge} ${styles.confirmed}`}>
        <Check weight="bold" aria-hidden="true" />
        {t('confirmed')}
      </span>
    );
  }
  if (!isHere(intake)) return <span className={styles.muted}>{t('closed')}</span>;
  const [best] = intake.matches ?? [];
  if (best) {
    return (
      <span className={`${styles.badge} ${styles.waiting}`}>
        <Tag weight="bold" aria-hidden="true" />
        {best.score === null ? t('toLook') : t('scoreToLook', { score: best.score })}
      </span>
    );
  }
  if (intake.animal?.status.startsWith('ADOPTION_')) return <StatusTag status="adoption" />;
  return <span className={styles.muted}>{t('nobody')}</span>;
}

function Row({
  intake,
  selected,
  onSelect,
}: {
  intake: ShelterSighting;
  selected: boolean;
  onSelect: () => void;
}) {
  const t = useTranslations('panel');
  const text = useAnimalText();
  const when = useWhen();

  return (
    <button type="button" className={styles.row} aria-expanded={selected} onClick={onSelect}>
      {intake.photo ? (
        <Photo {...headFirst(intake.photo, 'thumb')} alt="" className={styles.thumb} />
      ) : (
        <span className={`${styles.thumb} ${styles.unpictured}`}>
          <Camera weight="bold" aria-hidden="true" />
        </span>
      )}
      <span className={styles.title}>{text.summary(intake)}</span>
      <span className={`${styles.cell} ${styles.when}`}>
        <span>
          {when.short(intake.occurredAt, intake.location)}
          {intake.areaLabel && <span className={styles.muted}>{intake.areaLabel}</span>}
        </span>
      </span>
      <span className={`${styles.cell} ${styles.chip}`}>
        {intake.chipLast4 ? (
          <>
            <Check weight="bold" aria-hidden="true" />
            {t('chipRead', { digits: intake.chipLast4 })}
          </>
        ) : (
          <>
            <X weight="bold" aria-hidden="true" />
            {t('noChip')}
          </>
        )}
      </span>
      <span className={`${styles.cell} ${styles.owner}`}>
        <OwnerBadge intake={intake} />
      </span>
    </button>
  );
}

function Detail({ intake, shelterId, data, set, reload }: PartProps & { intake: ShelterSighting }) {
  const t = useTranslations('panel');
  const text = useAnimalText();
  const errorText = useErrorText();
  const [closing, setClosing] = useState(false);
  const [reopening, setReopening] = useState(false);
  const [busy, setBusy] = useState<'close' | 'adopt' | 'reopen'>();
  const [problem, setProblem] = useState<string>();
  const [key] = useState(() => crypto.randomUUID());
  const offered = intake.animal?.status.startsWith('ADOPTION_') ?? false;

  const run = async (kind: 'close' | 'adopt' | 'reopen', step: () => Promise<void>) => {
    setBusy(kind);
    setProblem(undefined);
    try {
      await step();
    } catch (error) {
      setProblem(errorText(error));
    } finally {
      setBusy(undefined);
    }
  };

  const close = () =>
    run('close', async () => {
      const closed = await closeIntake(shelterId, intake.id);
      set({
        ...data,
        intakes: data.intakes.map((each) => (each.id === closed.id ? closed : each)),
      });
      reload();
    });

  const reopen = (matchId: string) =>
    run('reopen', async () => {
      await answerClaim(shelterId, intake.id, matchId, 'reject');
      reload();
    });

  const offer = () =>
    run('adopt', async () => {
      await createShelterAnimal(shelterId, { sightingId: intake.id }, key);
      reload();
    });

  return (
    <div className={styles.detail}>
      {intake.photo && (
        <Photo
          {...headFirst(intake.photo)}
          alt={t('photoOf', { animal: text.summary(intake) })}
          className={styles.large}
        />
      )}
      <p>{[`${text.summary(intake)}.`, ...text.details(intake)].join(' ')}</p>
      {intake.comment && <p>{intake.comment}</p>}
      {intake.matches?.map((match) => (
        <MatchSummary
          key={match.report.code}
          match={match}
          claim={{ shelterId, sightingId: intake.id, onAnswered: reload }}
        />
      ))}
      {isHere(intake) && (
        <>
          {!offered && intake.status === 'ACTIVE' && (
            <Button
              variant="secondary"
              loading={busy === 'adopt'}
              icon={<House weight="bold" aria-hidden="true" />}
              onClick={() => void offer()}
            >
              {t('offer')}
            </Button>
          )}
          {closing ? (
            <div className={styles.confirm}>
              <p>{t('closeExplain')}</p>
              <Button loading={busy === 'close'} onClick={() => void close()}>
                {t('closeConfirm')}
              </Button>
              <Button variant="text" onClick={() => setClosing(false)}>
                {t('cancel')}
              </Button>
            </div>
          ) : (
            <Button variant="text" onClick={() => setClosing(true)}>
              {t('close')}
            </Button>
          )}
        </>
      )}
      {intake.closedAsFound && (
        <>
          <p>{t('foundNote')}</p>
          {reopening ? (
            <div className={styles.confirm}>
              <p>{t('reopenExplain')}</p>
              <Button
                loading={busy === 'reopen'}
                onClick={() => void reopen(intake.closedAsFound!.matchId)}
              >
                {t('reopenConfirm')}
              </Button>
              <Button variant="text" onClick={() => setReopening(false)}>
                {t('cancel')}
              </Button>
            </div>
          ) : (
            <Button variant="secondary" onClick={() => setReopening(true)}>
              {t('reopen')}
            </Button>
          )}
        </>
      )}
      <p role="alert" className={styles.error}>
        {problem}
      </p>
    </div>
  );
}
