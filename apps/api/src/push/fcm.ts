// Firebase Cloud Messaging (HTTP v1), for the Android app. Messages carry data
// only, so that the app itself shows them and acknowledges their arrival.
import { importPKCS8, SignJWT } from 'jose';
import { PushError, post } from './http.js';
import type { Delivery, Outgoing } from './outgoing.js';

export interface FcmAccount {
  projectId: string;
  clientEmail: string;
  privateKey: string;
  tokenUrl: string;
  apiUrl: string;
}

const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
/** A token is renewed this long before it expires. */
const MARGIN_MS = 60_000;

interface Failure {
  error?: { details?: { errorCode?: string }[] };
}

/** What Firebase says about a device that will never receive again. */
const GONE = new Set(['UNREGISTERED', 'SENDER_ID_MISMATCH']);

export class FcmClient {
  private token: { value: string; expiresAt: number } | undefined;

  constructor(private readonly account: FcmAccount) {}

  async send(
    registration: string,
    { payload, ttlSeconds, urgent, collapseKey }: Outgoing,
  ): Promise<Delivery> {
    const { apiUrl, projectId } = this.account;
    const response = await post(`${apiUrl}/v1/projects/${projectId}/messages:send`, {
      headers: {
        Authorization: `Bearer ${await this.accessToken()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: {
          token: registration,
          data: payload,
          android: {
            priority: urgent ? 'HIGH' : 'NORMAL',
            ttl: `${ttlSeconds}s`,
            collapse_key: collapseKey,
          },
        },
      }),
    });
    if (response.ok) return 'accepted';
    if (response.status === 401) this.token = undefined;

    const failure = (await response.json().catch(() => ({}))) as Failure;
    if (failure.error?.details?.some(({ errorCode }) => GONE.has(errorCode ?? ''))) return 'gone';
    throw new PushError(response.status);
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.expiresAt - MARGIN_MS > Date.now()) return this.token.value;

    const { clientEmail, privateKey, tokenUrl } = this.account;
    const assertion = await new SignJWT({ scope: SCOPE })
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
      .setIssuer(clientEmail)
      .setAudience(tokenUrl)
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(await importPKCS8(privateKey, 'RS256'));
    const response = await post(tokenUrl, {
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }),
    });
    if (!response.ok) throw new PushError(response.status);

    const granted = (await response.json()) as { access_token: string; expires_in: number };
    this.token = {
      value: granted.access_token,
      expiresAt: Date.now() + granted.expires_in * 1000,
    };
    return this.token.value;
  }
}
