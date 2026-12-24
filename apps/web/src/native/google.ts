// "Sign in with Google" with the accounts of the phone: the API gives a number to
// use once, the phone asks Google for a token that carries it, and the API checks it.
import { googleNonceSchema, signInSchema } from '@huellas/shared';
import type { SignIn } from '@huellas/shared';
import { deviceInfo } from '../api/account';
import { request } from '../api/client';
import { inTime, PERSON } from './answer';
import type { GoogleSignInPlugin } from './plugins';

/** `null` when the person closes the sheet. */
export async function signInWithGoogle(
  google: GoogleSignInPlugin,
  clientId: string,
): Promise<SignIn | null> {
  const { data } = await request('/api/v1/auth/google/nonce', {
    method: 'POST',
    schema: googleNonceSchema,
  });
  const { idToken } = await inTime(() => google.signIn({ clientId, nonce: data.nonce }), PERSON);
  if (!idToken) return null;
  const answer = await request('/api/v1/auth/google/token', {
    method: 'POST',
    body: { idToken, nonce: data.nonce, ...deviceInfo() },
    schema: signInSchema,
  });
  return answer.data;
}
