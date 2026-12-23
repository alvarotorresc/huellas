'use client';

// Becoming a verified shelter: everything asked at once, then what was decided.
import { SHELTER_KINDS } from '@huellas/shared';
import type {
  MemberInvitation,
  ShelterKind,
  Verification as Request,
  VerificationRequestInput,
} from '@huellas/shared';
import { Clock, MapPin } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';
import type { FormEvent } from 'react';
import {
  acceptInvitation,
  myVerifications,
  requestVerification,
  resubmitVerification,
} from '../../api/panel';
import { emailOf, phoneOf } from '../../drafts/payload';
import { Button } from '../../ui/Button';
import { ChipGroup } from '../../ui/ChipGroup';
import { ErrorState, LoadingList } from '../../ui/States';
import { TextField } from '../../ui/TextField';
import { LocationButton } from '../places/LocationButton';
import { PlaceSearch } from '../places/PlaceSearch';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';
import styles from './Panel.module.css';

export function Verification({
  invited,
  onJoined,
}: {
  invited: MemberInvitation[];
  onJoined: () => void;
}) {
  const t = useTranslations('verify');
  const errorText = useErrorText();
  const load = useCallback((signal: AbortSignal) => myVerifications(signal), []);
  const mine = useLoad(load);
  const [problem, setProblem] = useState<string>();
  const [joining, setJoining] = useState<string>();

  const join = async (id: string) => {
    setJoining(id);
    setProblem(undefined);
    try {
      await acceptInvitation(id);
      onJoined();
    } catch (error) {
      setProblem(errorText(error));
      setJoining(undefined);
    }
  };

  const latest = mine.data?.[0];
  return (
    <>
      {invited.map((invitation) => (
        <div key={invitation.id} className={styles.invitation}>
          <p>{t('invitedBy', { name: invitation.shelterName })}</p>
          <Button loading={joining === invitation.id} onClick={() => void join(invitation.id)}>
            {t('join', { name: invitation.shelterName })}
          </Button>
        </div>
      ))}
      <p role="alert" className={styles.error}>
        {problem}
      </p>
      {!mine.data && mine.error !== undefined ? (
        <ErrorState
          title={t('failed')}
          body={errorText(mine.error)}
          retryLabel={t('retry')}
          onRetry={mine.reload}
        />
      ) : !mine.data ? (
        <LoadingList message={t('loading')} count={1} />
      ) : latest?.status === 'REQUESTED' ? (
        <Waiting request={latest} />
      ) : latest?.status === 'REVOKED' ? (
        <div className={styles.status}>
          <h2>{t('revokedTitle')}</h2>
          <p>{t('reason', { reason: latest.revocationReason ?? '' })}</p>
        </div>
      ) : latest?.status === 'APPROVED' ? (
        <p>{t('approvedElsewhere', { name: latest.organisationName })}</p>
      ) : (
        <>
          {latest?.status === 'REJECTED' && (
            <div className={styles.status} role="status">
              <h2>{t('rejectedTitle')}</h2>
              <p>{t('reason', { reason: latest.rejectionReason ?? '' })}</p>
              <p>{t('rejectedNext')}</p>
            </div>
          )}
          <VerificationForm
            previous={latest}
            onSent={(request) =>
              mine.set([request, ...mine.data!.filter((each) => each.id !== request.id)])
            }
          />
        </>
      )}
    </>
  );
}

function Waiting({ request }: { request: Request }) {
  const t = useTranslations('verify');
  return (
    <div className={styles.status} role="status">
      <Clock weight="bold" aria-hidden="true" />
      <h2>{t('waitingTitle')}</h2>
      <p>{t('waiting', { name: request.organisationName, email: request.contactEmail })}</p>
    </div>
  );
}

interface Values {
  organisationName: string;
  organisationKind?: ShelterKind;
  taxId: string;
  address: string;
  location?: { lat: number; lng: number };
  contactEmail: string;
  contactPhone: string;
  website: string;
  social: string;
}

/** Written as people write them, without the scheme. */
export function webAddress(text: string): string | undefined {
  const value = text.trim();
  if (!value) return undefined;
  const full = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  return URL.canParse(full) && new URL(full).hostname.includes('.') ? full : undefined;
}

export function requestOf(values: Values): VerificationRequestInput | null {
  const email = emailOf(values.contactEmail);
  const phone = values.contactPhone.trim() ? phoneOf(values.contactPhone) : undefined;
  const taxId = values.taxId.trim();
  const website = webAddress(values.website);
  const social = webAddress(values.social);
  if (
    values.organisationName.trim().length < 2 ||
    !values.organisationKind ||
    values.address.trim().length < 5 ||
    !values.location ||
    !email ||
    (values.contactPhone.trim() && !phone) ||
    (taxId && taxId.length < 5) ||
    (values.website.trim() && !website) ||
    (values.social.trim() && !social)
  ) {
    return null;
  }
  return {
    organisationName: values.organisationName.trim(),
    organisationKind: values.organisationKind,
    address: values.address.trim(),
    location: values.location,
    contactEmail: email,
    ...(taxId && { taxId }),
    ...(phone && { contactPhone: phone }),
    ...(website && { website }),
    ...(social && { socialLinks: [social] }),
  };
}

function VerificationForm({
  previous,
  onSent,
}: {
  previous?: Request;
  onSent: (request: Request) => void;
}) {
  const t = useTranslations('verify');
  const errorText = useErrorText();
  const [values, setValues] = useState<Values>(() => ({
    organisationName: previous?.organisationName ?? '',
    organisationKind: previous?.organisationKind,
    taxId: previous?.taxId ?? '',
    address: previous?.address ?? '',
    location: previous?.location,
    contactEmail: previous?.contactEmail ?? '',
    contactPhone: previous?.contactPhone ?? '',
    website: previous?.website ?? '',
    social: previous?.socialLinks[0] ?? '',
  }));
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [key, setKey] = useState(() => crypto.randomUUID());

  const set = (changes: Partial<Values>) => {
    setValues((old) => ({ ...old, ...changes }));
    setKey(crypto.randomUUID());
  };
  const field = (name: keyof Omit<Values, 'organisationKind' | 'location'>) => ({
    value: values[name],
    onChange: (event: { target: { value: string } }) => set({ [name]: event.target.value }),
  });
  const bad = (condition: boolean, message: string) => (asked && condition ? message : undefined);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setAsked(true);
    setProblem(undefined);
    const input = requestOf(values);
    if (!input) {
      setProblem(t('incomplete'));
      return;
    }
    setBusy(true);
    try {
      onSent(
        previous?.status === 'REJECTED'
          ? await resubmitVerification(previous.id, input)
          : await requestVerification(input, key),
      );
    } catch (error) {
      setProblem(errorText(error));
      setBusy(false);
    }
  };

  return (
    <form className={styles.form} onSubmit={(event) => void submit(event)} noValidate>
      <TextField
        label={t('organisationName')}
        maxLength={100}
        autoComplete="organization"
        error={bad(values.organisationName.trim().length < 2, t('required'))}
        {...field('organisationName')}
      />
      <div>
        <ChipGroup
          label={t('kind')}
          showLabel
          value={values.organisationKind}
          onChange={(organisationKind) => set({ organisationKind })}
          options={SHELTER_KINDS.map((value) => ({ value, label: t(`kinds.${value}`) }))}
        />
        <p role="alert" className={styles.error}>
          {bad(!values.organisationKind, t('kindMissing'))}
        </p>
      </div>
      <TextField label={t('taxId')} maxLength={20} hint={t('taxIdHint')} {...field('taxId')} />

      <h2>{t('seat')}</h2>
      <p className={styles.muted}>{t('publicNote')}</p>
      <TextField
        label={t('address')}
        maxLength={200}
        autoComplete="street-address"
        error={bad(values.address.trim().length < 5, t('required'))}
        {...field('address')}
      />
      <p className={styles.chosen} role="status">
        {values.location && (
          <>
            <MapPin weight="fill" aria-hidden="true" />
            {t('placed')}
          </>
        )}
      </p>
      <PlaceSearch
        label={t('findOnMap')}
        onPick={({ lat, lng, label }) =>
          set({ location: { lat, lng }, address: values.address || label })
        }
      />
      <LocationButton
        variant="secondary"
        label={t('atSeat')}
        onLocated={(location) => set({ location })}
      />
      <p role="alert" className={styles.error}>
        {bad(!values.location, t('placeMissing'))}
      </p>

      <h2>{t('contact')}</h2>
      <TextField
        type="email"
        label={t('email')}
        autoComplete="email"
        error={bad(!emailOf(values.contactEmail), t('emailInvalid'))}
        {...field('contactEmail')}
      />
      <TextField
        type="tel"
        label={t('phone')}
        autoComplete="tel"
        error={bad(
          values.contactPhone.trim() !== '' && !phoneOf(values.contactPhone),
          t('phoneInvalid'),
        )}
        {...field('contactPhone')}
      />
      <TextField
        label={t('website')}
        inputMode="url"
        autoCapitalize="none"
        error={bad(values.website.trim() !== '' && !webAddress(values.website), t('urlInvalid'))}
        {...field('website')}
      />
      <TextField
        label={t('social')}
        inputMode="url"
        autoCapitalize="none"
        hint={t('socialHint')}
        error={bad(values.social.trim() !== '' && !webAddress(values.social), t('urlInvalid'))}
        {...field('social')}
      />
      <p role="alert" className={styles.error}>
        {problem}
      </p>
      <Button type="submit" loading={busy} loadingLabel={t('sending')}>
        {t('send')}
      </Button>
    </form>
  );
}
