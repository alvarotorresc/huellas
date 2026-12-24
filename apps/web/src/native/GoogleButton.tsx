'use client';

import { GoogleLogo } from '@phosphor-icons/react/dist/ssr';
import { useState } from 'react';
import { keepCredentials } from '../api/credentials';
import { signedIn } from '../features/account/useSession';
import { Button } from '../ui/Button';
import { signInWithGoogle } from './google';
import { GoogleSignIn, inApp } from './plugins';
import { text } from './text';

/** Only rendered in a build that was given the client of Google. */
export default function GoogleButton({ onSignedIn }: { onSignedIn?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!inApp()) return null;

  const enter = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const result = await signInWithGoogle(GoogleSignIn, process.env.GOOGLE_SERVER_CLIENT_ID!);
      if (!result) return;
      keepCredentials(result);
      signedIn(result.me);
      onSignedIn?.();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button
        variant="secondary"
        loading={busy}
        icon={<GoogleLogo weight="bold" aria-hidden="true" />}
        onClick={() => void enter()}
      >
        {text('google.button')}
      </Button>
      <p role="alert">{failed && text('google.failed')}</p>
    </>
  );
}
