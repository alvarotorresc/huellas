// The reports somebody keeps an eye on. Nobody else learns who saved what.
import { savedReportSchema } from '@huellas/shared';
import { z } from 'zod';
import { request } from './client';

const savedPath = (code: string) => `/api/v1/saved-reports/${encodeURIComponent(code)}`;

export const savedReports = (signal?: AbortSignal) =>
  request('/api/v1/saved-reports?limit=100', {
    schema: z.array(savedReportSchema),
    signal,
    cache: 'no-store',
  }).then((answer) => answer.data);

export async function saveReport(code: string) {
  await request(savedPath(code), { method: 'PUT', schema: z.unknown() });
}

export async function unsaveReport(code: string) {
  await request(savedPath(code), { method: 'DELETE', schema: z.unknown() });
}
