// The message that is sent around, ready to paste anywhere.
import type { PublicLostReport } from '@huellas/shared';
import { useTranslations } from 'next-intl';
import { publicUrl } from '../shell/routes';
import { useAnimalText } from '../animal/describe';

export function useShareMessage() {
  const t = useTranslations('report');
  const animal = useAnimalText();

  return (report: PublicLostReport) => {
    const url = publicUrl(report.code);
    if (report.state !== 'OPEN') {
      const text =
        report.state === 'CLOSED_FOUND' && report.name
          ? t('closedShareText', { name: report.name })
          : '';
      return { title: report.name ?? report.code, text, url };
    }
    const name = animal.titleOf(report);
    const text = report.areaLabel
      ? t('shareText', { name, area: report.areaLabel })
      : t('shareTextNoArea', { name });
    return { title: name, text, url };
  };
}

export const whatsappUrl = ({ text, url }: { text: string; url: string }): string =>
  `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`.trim())}`;
