'use client';

// Six digits, typed or filled by the phone from the message. The last one sends.
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { TextField } from '../../ui/TextField';

interface Props {
  onCode: (code: string) => void;
  busy?: boolean;
  error?: string;
}

export function CodeField({ onCode, busy = false, error }: Props) {
  const t = useTranslations('account');
  const [code, setCode] = useState('');

  return (
    <TextField
      label={t('code')}
      value={code}
      inputMode="numeric"
      autoComplete="one-time-code"
      enterKeyHint="done"
      autoFocus
      // Spaces come along when a code is copied.
      maxLength={12}
      pending={busy ? t('checking') : undefined}
      error={error}
      onChange={(event) => {
        const digits = event.target.value.replace(/\D/g, '').slice(0, 6);
        setCode(digits);
        if (digits.length === 6 && digits !== code && !busy) onCode(digits);
      }}
    />
  );
}
