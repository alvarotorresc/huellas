// The message for the neighbours, written so that nobody has to write it in a hurry.
import type { OwnerLostReport } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import { useAnimalText, useWhen } from '../animal/describe';
import { publicUrl } from '../shell/routes';

export function useLossMessage() {
  const t = useTranslations('loss');
  const animal = useAnimalText();
  const when = useWhen();

  return (report: OwnerLostReport) => {
    const name = report.name ?? animal.titleOf(report);
    const moment = report.lostAt ? when.full(report.lostAt, report.location) : undefined;
    const lines = [
      report.areaLabel
        ? t('shareLost', { name, area: report.areaLabel })
        : t('shareLostNoArea', { name }),
      moment && t('shareWhen', { ...moment }),
      `${animal.summary(report)}.`,
      ...animal.details(report),
      report.marksNote,
      t('shareAsk'),
    ];
    return { title: name, text: lines.filter(Boolean).join(' '), url: publicUrl(report.code!) };
  };
}
