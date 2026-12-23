'use client';

// The code of a poster, typed or dictated over the phone.
import { appConfig, formatCode, parseCode } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError } from '../../api/client';
import { lookupCode } from '../../api/public';
import { Button } from '../../ui/Button';
import { TextField } from '../../ui/TextField';
import { useRoutes } from '../shell/routes';
import { useErrorText } from '../shell/useErrorText';
import styles from './CodeForm.module.css';

export const exampleCode = `${appConfig.codePrefix}-7K2QX`;

/** Finds where a code leads, and goes there. */
export function useOpenCode() {
  const t = useTranslations('code');
  const errorText = useErrorText();
  const routes = useRoutes();
  const router = useRouter();
  const [opening, setOpening] = useState(false);
  const [problem, setProblem] = useState<string>();

  const open = async (input: string) => {
    const code = parseCode(input, appConfig.codePrefix);
    if (!code) {
      setProblem(t('invalid', { example: exampleCode }));
      return;
    }
    setOpening(true);
    setProblem(undefined);
    try {
      const found = await lookupCode(formatCode(code, appConfig.codePrefix));
      router.push(
        found.kind === 'report'
          ? routes.report(found.report.code)
          : routes.adoption(found.animal.code),
      );
    } catch (error) {
      setProblem(
        error instanceof ApiError && error.code === 'NOT_AVAILABLE'
          ? t('notFound')
          : errorText(error),
      );
    } finally {
      setOpening(false);
    }
  };

  return { open, opening, problem, clear: () => setProblem(undefined) };
}

export function CodeForm() {
  const t = useTranslations('code');
  const { open, opening, problem, clear } = useOpenCode();
  const [code, setCode] = useState('');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void open(code);
  };

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <TextField
        label={t('label')}
        placeholder={t('placeholder')}
        value={code}
        autoCapitalize="characters"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="go"
        error={problem}
        onChange={(event) => {
          setCode(event.target.value);
          clear();
        }}
      />
      <Button
        type="submit"
        variant="secondary"
        inline
        loading={opening}
        loadingLabel={t('opening')}
      >
        {t('open')}
      </Button>
    </form>
  );
}
