// A stand-in for Google's authorization server: it signs identity tokens with its
// own key and checks the client secret, PKCE and that a code works once.
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import type { AuthConfig } from '../config.js';

export const CLIENT_ID = 'test-client';
const CLIENT_SECRET = 'not-a-real-secret';

export interface Grant {
  challenge: string;
  claims: Record<string, unknown>;
  /** Overrides of what an honest token would say. */
  issuer?: string;
  audience?: string;
  expiresAt?: number;
  forged?: boolean;
}

/** A token as the phone gets it, without any browser in between. */
export type TokenGrant = Omit<Grant, 'challenge'> & { algorithm?: 'HS256' | 'none' };

export async function startFakeGoogle() {
  const keys = await generateKeyPair('RS256');
  const other = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(keys.publicKey)), kid: 'one', alg: 'RS256' };
  const grants = new Map<string, Grant>();
  const exchanges: URLSearchParams[] = [];
  let issuer = '';

  const sign = (grant: TokenGrant) => {
    const token = new SignJWT(grant.claims)
      .setIssuer(grant.issuer ?? issuer)
      .setAudience(grant.audience ?? CLIENT_ID)
      .setIssuedAt()
      .setExpirationTime(grant.expiresAt ?? Math.floor(Date.now() / 1000) + 300);
    // What somebody forging a token would try: the public key as a shared secret.
    if (grant.algorithm === 'HS256') {
      return token
        .setProtectedHeader({ alg: 'HS256', kid: 'one' })
        .sign(new TextEncoder().encode(JSON.stringify(jwk)));
    }
    return token
      .setProtectedHeader({ alg: 'RS256', kid: 'one' })
      .sign(grant.forged ? other.privateKey : keys.privateKey);
  };

  const server = createServer((request, response) => {
    const answer = (status: number, body: object) => {
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify(body));
    };
    if (request.url === '/certs') return answer(200, { keys: [jwk] });

    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      const form = new URLSearchParams(Buffer.concat(chunks).toString());
      exchanges.push(form);
      const code = form.get('code') ?? '';
      const grant = grants.get(code);
      grants.delete(code);
      const proof = createHash('sha256')
        .update(form.get('code_verifier') ?? '')
        .digest('base64url');
      if (!grant || grant.challenge !== proof || form.get('client_secret') !== CLIENT_SECRET) {
        return answer(400, { error: 'invalid_grant' });
      }
      void sign(grant).then((idToken) => answer(200, { id_token: idToken, token_type: 'Bearer' }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const config: AuthConfig['google'] = {
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    authorizationUrl: `${issuer}/authorize`,
    tokenUrl: `${issuer}/token`,
    jwksUrl: `${issuer}/certs`,
    issuers: [issuer],
  };

  return {
    config,
    exchanges,
    /** The token Android hands to the app. */
    async idToken(grant: TokenGrant): Promise<string> {
      const signed = await sign(grant);
      if (grant.algorithm !== 'none') return signed;
      const header = Buffer.from('{"alg":"none"}').toString('base64url');
      return `${header}.${signed.split('.')[1]!}.`;
    },
    /** What happens on Google's screen: the person accepts and gets a code. */
    grant(grant: Grant): string {
      const code = randomUUID();
      grants.set(code, grant);
      return code;
    },
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

export type FakeGoogle = Awaited<ReturnType<typeof startFakeGoogle>>;
