'use client';

import { Megaphone } from '@phosphor-icons/react/dist/ssr';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { phoneOf } from '../../drafts/payload';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Switch } from '../../ui/Switch';
import { TextField } from '../../ui/TextField';
import { PlaceFields, placeProblem } from '../places/PlaceFields';
import type { PlaceProblem, PlaceValue } from '../places/PlaceFields';
import { StepForm } from '../sighting/StepForm';
import styles from './Lost.module.css';
import type { StepProps } from './step';
import type { Sending } from './useLossSend';

const CHOICES = ['now', 'hour', 'other'] as const;

const TIME_PROBLEMS = {
  time: 'timeMissing',
  date: 'dateMissing',
  future: 'dateFuture',
} as const;

interface Props extends Omit<StepProps, 'onNext'> {
  name: string;
  sending: Sending | null;
  onPublish: () => void;
}

export function StepPlace({ draft, update, onBack, name, sending, onPublish }: Props) {
  const t = useTranslations('loss');
  const [problem, setProblem] = useState<PlaceProblem | 'phone'>();
  const { showPhone, phone } = draft;
  const badPhone = showPhone && !phoneOf(phone);

  const change = (changes: PlaceValue) => {
    setProblem(undefined);
    update(changes);
  };

  const publish = () => {
    const found = placeProblem(draft) ?? (badPhone ? 'phone' : null);
    if (found) setProblem(found);
    else onPublish();
  };

  return (
    <StepForm
      title={t('steps.place')}
      onBack={onBack}
      onNext={publish}
      action={
        <Button
          type="submit"
          loading={sending !== null}
          loadingLabel={sending ? t(`sending.${sending}`) : undefined}
          icon={<Megaphone weight="bold" aria-hidden="true" />}
        >
          {t('publish')}
        </Button>
      }
    >
      <PlaceFields
        value={draft}
        onChange={change}
        choices={CHOICES}
        whereLabel={t('where', { name })}
        mapLabel={t('mapLabel')}
        whenLabel={t('when', { name })}
        choiceLabels={{ other: t('earlier') }}
        note={t('zoneNote')}
        placeError={problem === 'place' && t('placeMissing')}
        timeError={
          problem && problem !== 'place' && problem !== 'phone' && t(TIME_PROBLEMS[problem])
        }
      >
        <Card className={styles.phone}>
          <Switch
            label={t('callMe')}
            detail={t('callMeDetail')}
            checked={showPhone}
            onChange={(next) => update({ showPhone: next })}
          />
          {showPhone && (
            <TextField
              type="tel"
              label={t('phone')}
              value={phone}
              autoComplete="tel"
              error={problem === 'phone' ? t('phoneInvalid') : undefined}
              onChange={(event) => {
                setProblem(undefined);
                update({ phone: event.target.value });
              }}
            />
          )}
        </Card>
      </PlaceFields>
    </StepForm>
  );
}
