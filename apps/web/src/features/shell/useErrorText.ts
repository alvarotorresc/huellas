import { ERROR_MESSAGES } from '@huellas/shared';
import type { ErrorCode } from '@huellas/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback } from 'react';
import { ApiError } from '../../api/client';
import type { ClientErrorCode } from '../../api/client';

const CLIENT: readonly string[] = [
  'OFFLINE',
  'TIMEOUT',
  'UNREACHABLE',
  'BAD_RESPONSE',
] satisfies ClientErrorCode[];

/** The words for a failure: chosen by its code, never taken from the answer. */
export function useErrorText() {
  const locale = useLocale();
  const t = useTranslations('errors');

  return useCallback(
    (error: unknown): string => {
      const code = error instanceof ApiError ? error.code : 'INTERNAL_ERROR';
      if (CLIENT.includes(code)) return t(code as ClientErrorCode);
      return ERROR_MESSAGES[locale][code as ErrorCode] ?? ERROR_MESSAGES[locale].INTERNAL_ERROR;
    },
    [locale, t],
  );
}
