// "Sign in with Google" with the accounts of the phone: the API gives a number to
// use once, the phone asks Google for a token that carries it, and the API checks it.
import { z } from 'zod';
import { deviceInfo } from '../api/account';
import { request } from '../api/client';
import type { SignIn } from '../api/account';
import type { GoogleSignInPlugin } from './plugins';

const signInSchema = z.object({
  me: z.object({ id: z.string(), email: z.string().nullable() }),
  token: z.string().optional(),
  deviceKey: z.string().optional(),
  isNewAccount: z.boolean(),
});

/** `null` when the person closes the sheet. */
export async function signInWithGoogle(
  google: GoogleSignInPlugin,
  clientId: string,
): Promise<SignIn | null> {
  const { data } = await request('/api/v1/auth/google/nonce', {
    method: 'POST',
    schema: z.object({ nonce: z.string() }),
  });
  const { idToken } = await google.signIn({ clientId, nonce: data.nonce });
  if (!idToken) return null;
  const answer = await request('/api/v1/auth/google/token', {
    method: 'POST',
    body: { idToken, nonce: data.nonce, ...deviceInfo() },
    schema: signInSchema,
  });
  return answer.data;
}
