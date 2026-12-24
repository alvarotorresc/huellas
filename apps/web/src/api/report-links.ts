// What the owner does from the link of an email about their report, without
// signing in. The token travels in the body, so that no address or log keeps it.
import { reportLinkViewSchema } from '@huellas/shared';
import { request } from './client';

async function send(action: 'view' | 'keep', token: string) {
  const { data } = await request(`/api/v1/report-links/${action}`, {
    method: 'POST',
    body: { token },
    schema: reportLinkViewSchema,
  });
  return data;
}

/** Looking changes nothing. */
export const viewReportLink = (token: string) => send('view', token);

/** Keeps an open report going, or publishes again one that was put away. */
export const keepReport = (token: string) => send('keep', token);
