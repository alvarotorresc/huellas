'use client';

// Signing in without a password: a code or a link by email, or Google. It is shown
// inside whatever needed it, so that what was already written stays.
import { emailOf } from '../../drafts/payload';
import { EnvelopeSimple, GoogleLogo } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { deviceInfo, requestCode, requestLink, verifyCode } from '../../api/account';
import { captchaSource } from '../../api/captcha';
import { ApiError } from '../../api/client';
import { API_URL } from '../../api/config';
import { keepCredentials } from '../../api/credentials';
import { GoogleSlot } from '../../native/slots';
import { Button, ButtonLink } from '../../ui/Button';
import { TextField } from '../../ui/TextField';
import { useErrorText } from '../shell/useErrorText';
import { CodeField } from './CodeField';
import { CODE_MINUTES, forgetPending, keepPending, loadPending } from './pending';
import type { Pending } from './pending';
import { signedIn } from './useSession';
import { Waitlist } from './Waitlist';
import styles from './Account.module.css';

const captcha = captchaSource();

/** The API asks for a captcha after a few emails from the same place. */
async function withCaptcha<T>(send: (solution?: string) => Promise<T>): Promise<T> {
  try {
    return await send();
  } catch (error) {
    if (error instanceof ApiError && error.code === 'CAPTCHA_REQUIRED') {
      return send(await captcha.take());
    }
    throw error;
  }
}

export function googleAddress(returnTo: string): string {
  const back = `${returnTo}${returnTo.includes('?') ? '&' : '?'}google=1`;
  const query = new URLSearchParams({ returnTo: back, timeZone: deviceInfo().timeZone });
  return `${API_URL}/api/v1/auth/google?${query}`;
}

interface Props {
  /** Where the link of the email and Google bring the person back to. */
  returnTo: string;
  onSignedIn?: () => void;
  /** Why the email is asked for there, before how it works. */
  note?: string;
  /** Something else is the thing to do on that screen. */
  quiet?: boolean;
}

export function SignIn({ returnTo, onSignedIn, note, quiet = false }: Props) {
  const t = useTranslations('account');
  const errorText = useErrorText();
  const [pending, setPending] = useState<Pending | null>(() => loadPending());
  const [email, setEmail] = useState(pending?.email ?? '');
  const [busy, setBusy] = useState<'code' | 'link' | 'check' | null>(null);
  const [problem, setProblem] = useState<string>();
  /** The address was proven, and no account can be made for it for now. */
  const [paused, setPaused] = useState<string>();
  // Read once: the clock of the page is enough to say that a code is old.
  const [now] = useState(() => Date.now());

  const send = async (kind: 'code' | 'link') => {
    const address = emailOf(email);
    if (!address) {
      setProblem(t('emailInvalid'));
      return;
    }
    setBusy(kind);
    setProblem(undefined);
    try {
      const requestId =
        kind === 'code'
          ? await withCaptcha((solution) => requestCode(address, solution))
          : await withCaptcha((solution) => requestLink(address, solution).then(() => undefined));
      const next = { email: address, requestId, sentAt: Date.now(), returnTo };
      keepPending(next);
      setPending(next);
    } catch (error) {
      setProblem(errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const check = async (code: string) => {
    if (!pending?.requestId) return;
    setBusy('check');
    setProblem(undefined);
    try {
      const result = await verifyCode(pending.email, code, pending.requestId);
      keepCredentials(result);
      forgetPending();
      signedIn(result.me);
      onSignedIn?.();
    } catch (error) {
      if (error instanceof ApiError && error.code === 'SIGNUPS_PAUSED') {
        forgetPending();
        setPaused(pending.email);
      } else setProblem(errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const change = () => {
    forgetPending();
    setPending(null);
    setProblem(undefined);
  };

  if (paused) return <Waitlist email={paused} />;

  if (pending) {
    const old = pending.requestId && now - pending.sentAt > CODE_MINUTES * 60_000;
    return (
      <div className={styles.form}>
        <p role="status">
          {pending.requestId
            ? t('codeSent', { email: pending.email })
            : t('linkSent', { email: pending.email })}
        </p>
        {pending.requestId && (
          <CodeField
            key={pending.sentAt}
            busy={busy === 'check'}
            error={problem ?? (old ? t('codeOld', { minutes: CODE_MINUTES }) : undefined)}
            onCode={(code) => void check(code)}
          />
        )}
        {!pending.requestId && problem && (
          <p role="alert" className={styles.error}>
            {problem}
          </p>
        )}
        <p className={styles.hint}>{pending.requestId ? t('orLink') : t('linkHint')}</p>
        <Button
          variant="secondary"
          loading={busy === 'code' || busy === 'link'}
          onClick={() => void send(pending.requestId ? 'code' : 'link')}
        >
          {t('again')}
        </Button>
        <Button variant="text" onClick={change}>
          {t('otherEmail')}
        </Button>
      </div>
    );
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void send('code');
  };

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <TextField
        type="email"
        label={t('email')}
        value={email}
        autoComplete="email"
        autoCapitalize="none"
        enterKeyHint="send"
        hint={[note, t('noPassword')].filter(Boolean).join(' ')}
        error={problem}
        onChange={(event) => {
          setEmail(event.target.value);
          setProblem(undefined);
        }}
      />
      <Button
        type="submit"
        variant={quiet ? 'secondary' : 'primary'}
        loading={busy === 'code'}
        icon={<EnvelopeSimple weight="bold" aria-hidden="true" />}
      >
        {t('sendCode')}
      </Button>
      <Button variant="text" loading={busy === 'link'} onClick={() => void send('link')}>
        {t('sendLink')}
      </Button>
      {process.env.GOOGLE_SIGN_IN === '1' && process.env.BUILD_TARGET !== 'static' && (
        <ButtonLink
          variant="secondary"
          icon={<GoogleLogo weight="bold" aria-hidden="true" />}
          href={googleAddress(returnTo)}
        >
          {t('google')}
        </ButtonLink>
      )}
      <GoogleSlot onSignedIn={onSignedIn} />
    </form>
  );
}
