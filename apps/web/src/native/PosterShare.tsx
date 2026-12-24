'use client';

import { Share } from '@capacitor/share';
import { ShareNetwork } from '@phosphor-icons/react/dist/ssr';
import { useState } from 'react';
import { Button } from '../ui/Button';
import { inApp, Shell } from './plugins';
import { sharePoster } from './poster';
import { text } from './text';

export default function PosterShare() {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!inApp()) return null;

  const send = async () => {
    const sheet = document.querySelector<HTMLElement>('[data-poster]');
    if (!sheet) return;
    setBusy(true);
    setFailed(false);
    try {
      await sharePoster(sheet, Shell, Share);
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
        icon={<ShareNetwork weight="bold" aria-hidden="true" />}
        onClick={() => void send()}
      >
        {text('poster.share')}
      </Button>
      <p role="alert">{failed && text('poster.failed')}</p>
    </>
  );
}
