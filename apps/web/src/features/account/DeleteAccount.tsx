'use client';

// What goes and what stays is said first. Then the email is confirmed again, and
// only then is there a button that deletes.
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { deleteAccount, deletionPreview } from '../../api/account';
import type { DeletionPreview } from '../../api/account';
import { Button } from '../../ui/Button';
import { useErrorText } from '../shell/useErrorText';
import { Reauth } from './Reauth';
import { signedOut } from './useSession';
import styles from './Account.module.css';

interface Props {
  onCancel: () => void;
  onDeleted: () => void;
}

export function DeleteAccount({ onCancel, onDeleted }: Props) {
  const t = useTranslations('account');
  const errorText = useErrorText();
  const [preview, setPreview] = useState<DeletionPreview>();
  const [step, setStep] = useState<'read' | 'reauth' | 'confirm'>('read');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  useEffect(() => {
    const controller = new AbortController();
    deletionPreview(controller.signal).then(setPreview, (error: unknown) => {
      if (!controller.signal.aborted) setProblem(errorText(error));
    });
    return () => controller.abort();
  }, [errorText]);

  const remove = async () => {
    setBusy(true);
    setProblem(undefined);
    try {
      await deleteAccount((preview?.sheltersLosingLastMember.length ?? 0) > 0);
      signedOut();
      onDeleted();
    } catch (error) {
      setProblem(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={styles.section}>
      {!preview && !problem && <p role="status">{t('loading')}</p>}
      {preview && (
        <>
          <p>{t('deleteIntro')}</p>
          <ul className={styles.consequences}>
            {preview.reports > 0 && <li>{t('deleteReports', { count: preview.reports })}</li>}
            {preview.sightings > 0 && <li>{t('deleteSightings', { count: preview.sightings })}</li>}
            {preview.sightings > 0 && <li>{t('deleteBrought')}</li>}
            {preview.animals > 0 && <li>{t('deleteAnimals', { count: preview.animals })}</li>}
            {preview.zones > 0 && <li>{t('deleteZones', { count: preview.zones })}</li>}
            {preview.sheltersLosingLastMember.map((shelter) => (
              <li key={shelter.id}>{t('deleteShelter', { name: shelter.name })}</li>
            ))}
            <li>{t('deleteNever')}</li>
          </ul>
        </>
      )}
      <p role="alert" className={styles.error}>
        {problem}
      </p>
      {preview && step === 'read' && (
        <Button variant="secondary" onClick={() => setStep('reauth')}>
          {t('deleteContinue')}
        </Button>
      )}
      {step === 'reauth' && <Reauth onDone={() => setStep('confirm')} />}
      {step === 'confirm' && (
        <Button loading={busy} onClick={() => void remove()}>
          {t('deleteConfirm')}
        </Button>
      )}
      <Button variant="text" onClick={onCancel}>
        {t('deleteCancel')}
      </Button>
    </section>
  );
}
