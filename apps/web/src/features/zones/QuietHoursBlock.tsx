'use client';

// One stretch of silence for all the zones. News of one's own animal is never
// silenced by it.
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { quietHours, setQuietHours } from '../../api/zones';
import type { QuietHours } from '../../api/zones';
import { PackCharacter } from '../../ui/pack/PackCharacter';
import { Switch } from '../../ui/Switch';
import { TextField } from '../../ui/TextField';
import { useErrorText } from '../shell/useErrorText';
import { useLoad } from '../shell/useLoad';
import styles from './Zones.module.css';

const NIGHT = { startMinute: 23 * 60, endMinute: 8 * 60 };

export const clock = (minute: number): string =>
  `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;

export function minuteOf(value: string): number | undefined {
  const [, hours, minutes] = /^(\d\d):(\d\d)/.exec(value) ?? [];
  return hours === undefined ? undefined : Number(hours) * 60 + Number(minutes);
}

export function QuietHoursBlock() {
  const t = useTranslations('zones');
  const errorText = useErrorText();
  const loaded = useLoad(quietHours);
  const [problem, setProblem] = useState<string>();
  const hours = loaded.data;

  // What was pressed shows at once; a refusal puts the old answer back.
  const change = async (next: QuietHours) => {
    const before = hours ?? null;
    setProblem(undefined);
    loaded.set(next);
    try {
      loaded.set(await setQuietHours(next));
    } catch (error) {
      loaded.set(before);
      setProblem(errorText(error));
    }
  };

  const retime = (which: 'startMinute' | 'endMinute', value: string) => {
    const minute = minuteOf(value);
    if (!hours || minute === undefined) return;
    const next = { ...hours, [which]: minute };
    if (next.startMinute === next.endMinute) setProblem(t('quietSame'));
    else void change(next);
  };

  if (hours === undefined) return null;

  return (
    <section className={styles.quiet} data-surface="block" aria-label={t('quiet')}>
      <Switch
        label={t('quiet')}
        detail={
          hours
            ? t('quietOn', { from: clock(hours.startMinute), to: clock(hours.endMinute) })
            : t('quietOff')
        }
        checked={hours !== null}
        onChange={(on) => void change(on ? NIGHT : null)}
      />
      {hours && (
        <div className={styles.times}>
          <TextField
            type="time"
            label={t('quietFrom')}
            defaultValue={clock(hours.startMinute)}
            onBlur={(event) => retime('startMinute', event.target.value)}
          />
          <TextField
            type="time"
            label={t('quietTo')}
            defaultValue={clock(hours.endMinute)}
            onBlur={(event) => retime('endMinute', event.target.value)}
          />
        </div>
      )}
      <p className={styles.mine}>{t('quietMine')}</p>
      <p role="alert">{problem}</p>
      <div className={styles.cat} aria-hidden="true">
        <PackCharacter character="loafcat" />
      </div>
    </section>
  );
}
