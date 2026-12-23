// Sharing with the sheet of the phone, or copying the link where there is none.
import { useTranslations } from 'next-intl';
import { useState } from 'react';

interface Shared {
  title: string;
  text: string;
  url: string;
}

export function useShare() {
  const t = useTranslations('report');
  const [message, setMessage] = useState('');

  const share = async (shared: Shared) => {
    setMessage('');
    if (navigator.share) {
      try {
        await navigator.share(shared);
        return;
      } catch (error) {
        // Closing the sheet is an answer, not a failure.
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(shared.url);
      setMessage(t('copied'));
    } catch {
      setMessage(t('copyFailed'));
    }
  };

  return { share, message };
}
