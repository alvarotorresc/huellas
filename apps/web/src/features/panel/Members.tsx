'use client';

// Who runs the shelter. All its members are equal; inviting and removing ask for
// a code first.
import type { ShelterMember } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError } from '../../api/client';
import { inviteMember, removeMember, shelterMembers } from '../../api/panel';
import { emailOf } from '../../drafts/payload';
import { Button } from '../../ui/Button';
import { ErrorState, LoadingList } from '../../ui/States';
import { TextField } from '../../ui/TextField';
import { Reauth } from '../account/Reauth';
import { useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';
import styles from './Panel.module.css';

type Pending =
  | { kind: 'invite'; email: string }
  | { kind: 'remove'; member: ShelterMember; confirmFreeze: boolean };

export function Members({ shelterId }: { shelterId: string }) {
  const t = useTranslations('panel');
  const routes = useRoutes();
  const router = useRouter();
  const errorText = useErrorText();
  const load = useCallback((signal: AbortSignal) => shelterMembers(shelterId, signal), [shelterId]);
  const list = useLoad(load);
  const [email, setEmail] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [done, setDone] = useState<string>();
  /** Waiting for a code, or for a yes to freeze the shelter. */
  const [pending, setPending] = useState<Pending>();
  const [needs, setNeeds] = useState<'reauth' | 'freeze'>();

  const run = async (action: Pending) => {
    setBusy(true);
    setProblem(undefined);
    setDone(undefined);
    setNeeds(undefined);
    try {
      if (action.kind === 'invite') {
        await inviteMember(shelterId, action.email);
        setEmail('');
        setDone(t('invited', { email: action.email }));
      } else {
        await removeMember(shelterId, action.member.id, action.confirmFreeze);
        if (action.member.you) {
          router.replace(routes.account);
          return;
        }
      }
      setPending(undefined);
      list.reload();
    } catch (error) {
      const code = error instanceof ApiError ? error.code : undefined;
      if (code === 'REAUTH_REQUIRED' || code === 'LAST_SHELTER_MEMBER') {
        setPending(action);
        setNeeds(code === 'REAUTH_REQUIRED' ? 'reauth' : 'freeze');
      } else {
        setProblem(errorText(error));
      }
    } finally {
      setBusy(false);
    }
  };

  const invite = (event: FormEvent) => {
    event.preventDefault();
    const address = emailOf(email);
    setInvalid(!address);
    if (address) void run({ kind: 'invite', email: address });
  };

  if (!list.data) {
    return list.error === undefined ? (
      <LoadingList message={t('loading')} count={2} />
    ) : (
      <ErrorState
        title={t('failed')}
        body={errorText(list.error)}
        retryLabel={t('retry')}
        onRetry={list.reload}
      />
    );
  }

  return (
    <div className={styles.section}>
      <header className={styles.head}>
        <h1>{t('tabs.members')}</h1>
      </header>
      <p className={styles.muted}>{t('removeNote')}</p>
      <ul className={styles.history}>
        {list.data.map((member) => (
          <li key={member.id} className={styles.member}>
            <span>
              <strong>{member.email}</strong>
              <span className={styles.muted}>
                {member.you
                  ? t('you')
                  : t(member.status === 'INVITED' ? 'pendingInvite' : 'member')}
              </span>
            </span>
            <Button
              variant="text"
              inline
              onClick={() => void run({ kind: 'remove', member, confirmFreeze: false })}
            >
              {t(member.you ? 'leave' : 'removeMember')}
              <span className="visually-hidden"> {member.email}</span>
            </Button>
          </li>
        ))}
      </ul>

      {needs === 'reauth' && pending && <Reauth onDone={() => void run(pending)} />}
      {needs === 'freeze' && pending?.kind === 'remove' && (
        <div className={styles.confirm} role="alert">
          <p>{t('lastMember')}</p>
          <Button loading={busy} onClick={() => void run({ ...pending, confirmFreeze: true })}>
            {t('freezeConfirm')}
          </Button>
          <Button variant="text" onClick={() => setNeeds(undefined)}>
            {t('cancel')}
          </Button>
        </div>
      )}

      <form className={styles.form} onSubmit={invite} noValidate>
        <h2>{t('invite')}</h2>
        <TextField
          type="email"
          label={t('inviteEmail')}
          hint={t('inviteHint')}
          value={email}
          autoComplete="off"
          error={invalid ? t('emailInvalid') : undefined}
          onChange={(event) => {
            setEmail(event.target.value);
            setInvalid(false);
          }}
        />
        <Button type="submit" loading={busy}>
          {t('inviteSend')}
        </Button>
      </form>
      <p role="status" className={done ? styles.success : undefined}>
        {done}
      </p>
      <p role="alert" className={styles.error}>
        {problem}
      </p>
    </div>
  );
}
