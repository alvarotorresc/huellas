'use client';

// One case with everything needed to decide it on one screen: what it is, what was
// said about it, who has read a contact, and what can be done.
import type { CaseAction, CaseDetail, CaseKind } from '@huellas/shared';
import { FINDER_COMPLAINT_REASONS } from '@huellas/shared';
import { ArrowLeft, ArrowSquareOut, LockSimple } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import {
  caseDetail,
  claimCase,
  readContact,
  reactivateShelter,
  reopenSighting,
  resolveCase,
  restoreCase,
} from '../../api/admin';
import { isContentChanged } from '../../api/client';
import { emailOf } from '../../drafts/payload';
import { Button, ButtonLink } from '../../ui/Button';
import { ChipGroup } from '../../ui/ChipGroup';
import { LoadingList } from '../../ui/States';
import { TextField } from '../../ui/TextField';
import { useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';
import styles from './Admin.module.css';
import { CasePhoto } from './CasePhoto';
import { Confirm } from './Confirm';
import { Failure } from './Failure';
import { URGENCY_ICONS, useReasonText } from './Queue';
import { dateTime, shortId } from './when';

interface Props {
  kind: CaseKind;
  id: string;
  onDone: (message: string) => void;
}

export function CaseScreen({ kind, id, onDone }: Props) {
  const t = useTranslations('admin');
  const routes = useRoutes();
  const load = useCallback((signal: AbortSignal) => caseDetail(kind, id, signal), [kind, id]);
  const { data, error, reload } = useLoad(load);

  return (
    <>
      <Link href={routes.admin} className={styles.back}>
        <ArrowLeft weight="bold" aria-hidden="true" />
        {t('case.back')}
      </Link>
      <h1>{t(`kind.${kind}`)}</h1>
      {error !== undefined && !data ? (
        <Failure error={error} onRetry={reload} />
      ) : !data ? (
        <LoadingList message={t('loading')} count={2} />
      ) : (
        <Detail detail={data} onDone={onDone} reload={reload} />
      )}
    </>
  );
}

/** The labels of the free text of a case, by the name of its field. */
const TEXT_FIELDS = [
  'comment',
  'marksNote',
  'handedOverByNote',
  'description',
  'needs',
  'temperament',
  'adoptionRequirements',
  'address',
  'openingHours',
  'taxId',
  'website',
  'publicEmail',
  'publicPhone',
  'contactEmail',
  'contactPhone',
] as const;

function Detail({
  detail,
  onDone,
  reload,
}: {
  detail: CaseDetail;
  onDone: (message: string) => void;
  reload: () => void;
}) {
  const t = useTranslations('admin');
  const routes = useRoutes();
  const reason = useReasonText();
  const { case: summary, content, complaints, reveals, confirmationsUndone } = detail;
  const Icon = URGENCY_ICONS[summary.urgency];
  const name = content.name;

  const status = (value: string) => {
    const key = `status.${value as 'OPEN'}` as const;
    return t.has(key) ? t(key) : value;
  };
  const page =
    content.status === 'WITHDRAWN' || content.withheld
      ? null
      : summary.kind === 'REPORT' && content.reportCode
        ? routes.report(content.reportCode)
        : summary.kind === 'SIGHTING' && content.sightingId
          ? routes.exploreSighting(content.sightingId)
          : summary.kind === 'SHELTER' && content.shelterId
            ? routes.shelter(content.shelterId)
            : null;

  return (
    <>
      <p className={styles.urgency} data-urgency={summary.urgency}>
        <Icon weight="bold" aria-hidden="true" />
        {t(`urgency.${summary.urgency}`)}
      </p>

      <section className={styles.block} aria-labelledby="case-content">
        <h2 id="case-content">{t('case.what')}</h2>
        {content.photos.length > 0 && (
          <div className={styles.photos}>
            {content.photos.map((path, index) => (
              <CasePhoto key={path} path={path} label={t('case.photo', { index: index + 1 })} />
            ))}
          </div>
        )}
        <dl className={styles.facts}>
          {name && <Fact label={t('field.name')} value={name} />}
          {content.species && (
            <Fact label={t('field.species')} value={t(`species.${content.species}`)} />
          )}
          {content.status && <Fact label={t('field.status')} value={status(content.status)} />}
          {content.withheld && <Fact label={t('field.withheld')} value={t('case.withheld')} />}
          {content.areaLabel && <Fact label={t('field.area')} value={content.areaLabel} />}
          {TEXT_FIELDS.map((field) =>
            content.texts[field] ? (
              <Fact key={field} label={t(`field.${field}`)} value={content.texts[field]} />
            ) : null,
          )}
          {content.createdAt && (
            <Fact label={t('field.created')} value={dateTime(content.createdAt)} />
          )}
          {content.accountId && (
            <Fact label={t('field.account')} value={shortId(content.accountId)} />
          )}
        </dl>
        {page && (
          <Link href={page} className={styles.link} target="_blank">
            <ArrowSquareOut weight="bold" aria-hidden="true" />
            {t('case.seePublic')}
          </Link>
        )}
      </section>

      {complaints.length > 0 && (
        <section className={styles.block} aria-labelledby="case-complaints">
          <h2 id="case-complaints">{t('case.complaints', { count: complaints.length })}</h2>
          <ul className={styles.list}>
            {complaints.map((complaint) => (
              <li key={`${complaint.createdAt}-${complaint.reason}`}>
                <strong>{reason(complaint.reason)}</strong>
                {complaint.details && <blockquote>{complaint.details}</blockquote>}
                <span className={styles.muted}>
                  {[
                    dateTime(complaint.createdAt),
                    t(complaint.signedIn ? 'case.withAccount' : 'case.withoutAccount'),
                    status(complaint.status),
                    complaint.resolutionNote,
                  ]
                    .filter(Boolean)
                    .join('. ')}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={styles.block} aria-labelledby="case-reveals">
        <h2 id="case-reveals">{t('case.reveals')}</h2>
        {confirmationsUndone > 0 && <p>{t('case.undone', { count: confirmationsUndone })}</p>}
        {reveals.length === 0 ? (
          <p>{t('case.noReveals')}</p>
        ) : (
          <ul className={styles.list}>
            {reveals.map((entry) => (
              <li key={`${entry.revealedAt}-${entry.sightingId}`}>
                <span>
                  {t(`case.viewer.${entry.viewer}`)}
                  {', '}
                  {entry.accountId ? shortId(entry.accountId) : t('case.deletedAccount')}
                </span>
                <span className={styles.muted}>
                  {[
                    dateTime(entry.revealedAt),
                    entry.phoneOnly && t('case.phoneOnly'),
                    entry.reason,
                  ]
                    .filter(Boolean)
                    .join('. ')}
                </span>
              </li>
            ))}
          </ul>
        )}
        {content.sightingId && (content.hasPhone || content.hasEmail) && (
          <Contact
            sightingId={content.sightingId}
            phone={content.hasPhone}
            email={content.hasEmail}
          />
        )}
      </section>

      <Decisions detail={detail} onDone={onDone} reload={reload} />
    </>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/** A contact is read one at a time, saying why, and it is written down. */
function Contact({
  sightingId,
  phone,
  email,
}: {
  sightingId: string;
  phone: boolean;
  email: boolean;
}) {
  const t = useTranslations('admin');
  const [asking, setAsking] = useState(false);
  const [contact, setContact] = useState<{ phone: string | null; email: string | null }>();

  if (contact) {
    return (
      <p role="status" className={styles.contact}>
        {contact.phone && <a href={`tel:${contact.phone}`}>{contact.phone}</a>}
        {contact.email && <a href={`mailto:${contact.email}`}>{contact.email}</a>}
      </p>
    );
  }
  if (!asking) {
    return (
      <Button
        variant="secondary"
        icon={<LockSimple weight="bold" aria-hidden="true" />}
        onClick={() => setAsking(true)}
      >
        {t('case.readContact')}
      </Button>
    );
  }
  return (
    <Confirm
      title={t('case.readContact')}
      effects={t('case.contactEffects', {
        left: phone && email ? 'both' : phone ? 'phone' : 'email',
      })}
      note={{ label: t('case.contactReason') }}
      confirmLabel={t('case.contactConfirm')}
      onConfirm={async (reason) => setContact(await readContact(sightingId, reason))}
      onCancel={() => setAsking(false)}
    />
  );
}

const PENDING = ['PENDING', 'IN_REVIEW'];
const REMOVABLE: readonly CaseKind[] = ['REPORT', 'SIGHTING', 'LISTING'];

type Choice = CaseAction | 'RESTORE' | 'REOPEN';

function Decisions({
  detail,
  onDone,
  reload,
}: {
  detail: CaseDetail;
  onDone: (message: string) => void;
  reload: () => void;
}) {
  const t = useTranslations('admin');
  const routes = useRoutes();
  const reason = useReasonText();
  const errorText = useErrorText();
  const { case: summary, content, complaints } = detail;
  const { kind, id } = summary;
  const [chosen, setChosen] = useState<Choice>();
  /** What had been read when a decision was chosen: a later read does not count. */
  const [seen, setSeen] = useState(detail.version);
  const waiting = complaints.filter((complaint) => PENDING.includes(complaint.status));
  const firstReason = FINDER_COMPLAINT_REASONS.find((each) => each === waiting[0]?.reason);
  const [told, setTold] = useState<(typeof FINDER_COMPLAINT_REASONS)[number] | undefined>(
    firstReason,
  );
  const [problem, setProblem] = useState<string>();

  const removed = content.withheld || content.status === 'WITHDRAWN';
  const choices: Choice[] = [
    ...summary.actions.filter((action) => {
      // With nothing waiting there is nothing to turn down.
      if (action === 'DISMISS') return kind === 'HANDOVER' || waiting.length > 0;
      if (action === 'REMOVE') return !removed;
      return true;
    }),
    ...(removed && REMOVABLE.includes(kind) ? (['RESTORE'] as const) : []),
    ...(content.reopenable ? (['REOPEN'] as const) : []),
  ];

  if (kind === 'VERIFICATION') {
    return (
      <ButtonLink href={`${routes.admin}?view=verifications`}>
        {t('case.toVerifications')}
      </ButtonLink>
    );
  }
  if (kind === 'FROZEN_SHELTER') {
    return <Reactivate shelterId={id} onDone={onDone} />;
  }

  // Only the pairs of `ACTIONS_OF_CASE` happen, and a test holds them all to words.
  // Recovering is always about the sighting, whatever case led to it.
  const words = (choice: Choice) => {
    const pair = choice === 'REOPEN' ? 'SIGHTING_REOPEN' : `${kind}_${choice}`;
    return `decision.${pair as 'REPORT_REMOVE'}` as const;
  };
  const confirm = async (note: string) => {
    if (chosen === 'RESTORE') await restoreCase(kind, id, note);
    else if (chosen === 'REOPEN') await reopenSighting(content.sightingId!, note);
    else {
      try {
        await resolveCase(kind, id, {
          action: chosen!,
          note,
          ...(chosen === 'REMOVE' && told && { reason: told }),
          ...(chosen === 'DISMISS' && { version: seen }),
        });
      } catch (error) {
        if (!isContentChanged(error)) throw error;
        setChosen(undefined);
        setProblem(errorText(error));
        reload();
        return;
      }
    }
    onDone(t(`${words(chosen!)}.done`));
  };

  const choose = (choice: Choice) => {
    setSeen(detail.version);
    setProblem(undefined);
    setChosen(choice);
  };

  const claim = async () => {
    setProblem(undefined);
    try {
      await claimCase(kind, id);
      reload();
    } catch (error) {
      setProblem(errorText(error));
    }
  };

  return (
    <section className={styles.block} aria-labelledby="case-decide">
      <h2 id="case-decide">{t('case.decide')}</h2>
      {chosen ? (
        <Confirm
          key={chosen}
          title={t(`${words(chosen)}.title`)}
          effects={t(`${words(chosen)}.effects`)}
          confirmLabel={t(`${words(chosen)}.confirm`)}
          note={{
            label: t('case.note'),
            // The note of a shelter that is taken down is the reason it is told.
            hint:
              kind === 'SHELTER' && chosen === 'REMOVE' ? t('case.noteSent') : t('case.noteKept'),
          }}
          onConfirm={confirm}
          onCancel={() => setChosen(undefined)}
        >
          {chosen === 'REMOVE' && kind !== 'SHELTER' && (
            <ChipGroup
              label={t('case.told')}
              showLabel
              value={told}
              onChange={setTold}
              options={FINDER_COMPLAINT_REASONS.map((value) => ({ value, label: reason(value) }))}
            />
          )}
        </Confirm>
      ) : choices.length === 0 ? (
        <p>{t('case.nothing')}</p>
      ) : (
        <div className={styles.choices}>
          {choices.map((choice) => (
            <Button key={choice} variant="secondary" onClick={() => choose(choice)}>
              {t(`${words(choice)}.label`)}
            </Button>
          ))}
          {waiting.length > 0 && !summary.claimed && (
            <Button variant="text" onClick={() => void claim()}>
              {t('case.claim')}
            </Button>
          )}
          <p role="alert" className={styles.problem}>
            {problem}
          </p>
        </div>
      )}
    </section>
  );
}

function Reactivate({
  shelterId,
  onDone,
}: {
  shelterId: string;
  onDone: (message: string) => void;
}) {
  const t = useTranslations('admin');
  const [email, setEmail] = useState('');
  const [asking, setAsking] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const address = emailOf(email);

  return (
    <section className={styles.block} aria-labelledby="case-decide">
      <h2 id="case-decide">{t('case.decide')}</h2>
      <TextField
        type="email"
        label={t('reactivate.email')}
        hint={t('reactivate.hint')}
        value={email}
        autoCapitalize="none"
        autoComplete="off"
        error={invalid ? t('reactivate.invalid') : undefined}
        onChange={(event) => {
          setEmail(event.target.value);
          setInvalid(false);
          setAsking(false);
        }}
      />
      {asking && address ? (
        <Confirm
          title={t('reactivate.title')}
          effects={t('reactivate.effects', { email: address })}
          confirmLabel={t('reactivate.confirm')}
          onConfirm={async () => {
            await reactivateShelter(shelterId, address);
            onDone(t('reactivate.done'));
          }}
          onCancel={() => setAsking(false)}
        />
      ) : (
        <Button variant="secondary" onClick={() => (address ? setAsking(true) : setInvalid(true))}>
          {t('reactivate.label')}
        </Button>
      )}
    </section>
  );
}
