'use client';

// The second factor: a code of the authenticator, or a recovery code. The first
// time, the secret is shown once, with the codes to keep.
import { appConfig } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { confirmSecondFactor, enrollSecondFactor, verifySecondFactor } from '../../api/admin';
import { ApiError } from '../../api/client';
import { Button } from '../../ui/Button';
import { TextField } from '../../ui/TextField';
import { Reauth } from '../account/Reauth';
import { qrModules } from '../poster/qr';
import { useErrorText } from '../shell/useErrorText';
import styles from './Admin.module.css';

type Secret = Awaited<ReturnType<typeof enrollSecondFactor>>;

export function SecondFactor({ onDone }: { onDone: () => void }) {
  const t = useTranslations('admin');
  const errorText = useErrorText();
  const [secret, setSecret] = useState<Secret>();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [reauth, setReauth] = useState(false);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setProblem(undefined);
    try {
      await work();
    } catch (error) {
      if (error instanceof ApiError && error.code === 'REAUTH_REQUIRED') setReauth(true);
      else setProblem(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  const enroll = () => void run(async () => setSecret(await enrollSecondFactor()));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const typed = code.trim();
    if (!typed) {
      setProblem(t('factor.missing'));
      return;
    }
    void run(async () => {
      await (secret ? confirmSecondFactor(typed) : verifySecondFactor(typed));
      onDone();
    });
  };

  if (reauth) {
    return (
      <div className={styles.block}>
        <h2>{t('factor.title')}</h2>
        <Reauth
          onDone={() => {
            setReauth(false);
            enroll();
          }}
        />
      </div>
    );
  }

  return (
    <div className={styles.block}>
      <h2>{t(secret ? 'factor.setupTitle' : 'factor.title')}</h2>
      {secret ? <Setup secret={secret} /> : <p>{t('factor.lead')}</p>}
      <form className={styles.form} onSubmit={submit} noValidate>
        <TextField
          label={t(secret ? 'factor.firstCode' : 'factor.code')}
          value={code}
          inputMode={secret ? 'numeric' : 'text'}
          autoComplete="one-time-code"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={40}
          error={problem}
          onChange={(event) => {
            setCode(event.target.value);
            setProblem(undefined);
          }}
        />
        <Button type="submit" loading={busy}>
          {t(secret ? 'factor.confirm' : 'factor.enter')}
        </Button>
      </form>
      {!secret && (
        <Button variant="text" onClick={enroll}>
          {t('factor.first')}
        </Button>
      )}
    </div>
  );
}

function Setup({ secret }: { secret: Secret }) {
  const t = useTranslations('admin');
  const [copied, setCopied] = useState(false);
  const { size, path } = qrModules(secret.otpauthUri);
  const key = new URL(secret.otpauthUri).searchParams.get('secret') ?? '';

  return (
    <>
      <p>{t('factor.scan', { brand: appConfig.displayName })}</p>
      {/* A camera reads dark on light whatever the theme. */}
      <svg
        className={styles.qr}
        viewBox={`-2 -2 ${size + 4} ${size + 4}`}
        role="img"
        aria-label={t('factor.qr')}
        shapeRendering="crispEdges"
      >
        <rect x={-2} y={-2} width={size + 4} height={size + 4} fill="#ffffff" />
        <path d={path} fill="#000000" />
      </svg>
      <p>
        {t('factor.byHand')}{' '}
        <a href={secret.otpauthUri} className={styles.inline}>
          {t('factor.openApp')}
        </a>
      </p>
      <p className={styles.code}>{key.match(/.{1,4}/g)?.join(' ')}</p>
      <h3>{t('factor.recoveryTitle')}</h3>
      <p>{t('factor.recovery')}</p>
      <ul className={styles.codes}>
        {secret.recoveryCodes.map((each) => (
          <li key={each}>{each}</li>
        ))}
      </ul>
      <Button
        variant="secondary"
        onClick={() =>
          void navigator.clipboard
            .writeText(secret.recoveryCodes.join('\n'))
            .then(() => setCopied(true))
        }
      >
        {t(copied ? 'factor.copied' : 'factor.copy')}
      </Button>
    </>
  );
}
