'use client';

// Whoever adopts gets the profile of the animal with the code the shelter gives.
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { FormEvent } from 'react';
import type { AnimalDto } from '@huellas/shared';
import { acceptAnimal } from '../../api/transfers';
import { Button } from '../../ui/Button';
import { TextField } from '../../ui/TextField';
import { useErrorText } from '../shell/useErrorText';
import styles from './Animals.module.css';

export function AdoptionCode({ onAdopted }: { onAdopted: (animal: AnimalDto) => void }) {
  const t = useTranslations('animals');
  const errorText = useErrorText();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  if (!open) {
    return (
      <Button variant="text" aria-expanded={false} onClick={() => setOpen(true)}>
        {t('adopted')}
      </Button>
    );
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!code.trim()) {
      setProblem(t('codeMissing'));
      return;
    }
    setBusy(true);
    setProblem(undefined);
    try {
      onAdopted(await acceptAnimal(code.trim()));
    } catch (error) {
      setProblem(errorText(error));
      setBusy(false);
    }
  };

  return (
    <form className={styles.adoption} onSubmit={(event) => void submit(event)} noValidate>
      <TextField
        label={t('adoptionCode')}
        value={code}
        maxLength={40}
        autoCapitalize="characters"
        autoComplete="off"
        spellCheck={false}
        error={problem}
        onChange={(event) => {
          setCode(event.target.value);
          setProblem(undefined);
        }}
      />
      <Button type="submit" loading={busy}>
        {t('addAdopted')}
      </Button>
    </form>
  );
}
