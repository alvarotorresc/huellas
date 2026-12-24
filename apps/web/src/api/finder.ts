// What whoever saw an animal does from the link of an email, without an account.
// The token travels in the body, so that no address or log keeps it.
import { finderContactSchema } from '@huellas/shared';
import type { ContactUndo } from '@huellas/shared';
import { request } from './client';

async function send(action: 'view' | 'answer' | 'undo', body: object) {
  const { data } = await request(`/api/v1/contact-requests/${action}`, {
    method: 'POST',
    body,
    schema: finderContactSchema,
  });
  return data;
}

export const viewContactRequest = (token: string) => send('view', { token });

export const answerContactRequest = (token: string, grant: boolean) =>
  send('answer', { token, grant });

export const takeContactBack = (token: string, reason?: ContactUndo['reason']) =>
  send('undo', { token, reason });
