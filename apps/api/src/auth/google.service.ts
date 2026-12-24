import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { JWTPayload } from 'jose';
import { PinoLogger } from 'nestjs-pino';
import { z } from 'zod';
import { AppError } from '../common/app-error.js';
import { PrismaService } from '../database/prisma.service.js';
import { appKey } from '../rate-limit/index.js';
import { AUTH_CONFIG } from './config.js';
import type { AuthConfig } from './config.js';

const FLOW_SECONDS = 10 * 60;
const TIMEOUT_MS = 5000;

/** What the browser keeps between leaving for Google and coming back. */
const flow = z.object({
  state: z.string(),
  nonce: z.string(),
  verifier: z.string(),
  returnTo: z.string(),
  timeZone: z.string(),
  expiresAt: z.number(),
});
export type Flow = z.infer<typeof flow>;

export interface GoogleIdentity {
  subject: string;
  email: string;
}

const random = () => randomBytes(32).toString('base64url');
const hashed = (value: string) => createHash('sha256').update(value).digest('base64url');

/** A path of the web application, never an address somewhere else. */
export function safeReturnPath(path: string | undefined, webUrl: string): string {
  if (!path?.startsWith('/') || /[\\\p{Cc}]/u.test(path)) return '/';
  const target = new URL(path, webUrl);
  // `//host` and its like leave the site even though they start with a slash.
  return target.origin === webUrl && !target.pathname.startsWith('//')
    ? `${target.pathname}${target.search}`
    : '/';
}

/**
 * The two ways of proving a Google identity: on the web, the authorization code
 * flow with PKCE, run by the server, so nothing of Google loads before; in the
 * Android app, a token the phone gets and hands over.
 */
@Injectable()
export class GoogleService {
  private readonly key = appKey('google-flow');
  private jwks: ReturnType<typeof createRemoteJWKSet> | undefined;

  constructor(
    private readonly logger: PinoLogger,
    private readonly prisma: PrismaService,
    @Inject(AUTH_CONFIG) private readonly config: AuthConfig,
  ) {}

  /** Where to send the browser, and the sealed flow it must bring back. */
  start(returnTo: string | undefined, timeZone: string): { url: string; cookie: string } {
    const google = this.settings();
    const state: Flow = {
      state: random(),
      nonce: random(),
      verifier: random(),
      returnTo: safeReturnPath(returnTo, this.config.webUrl),
      timeZone,
      expiresAt: Date.now() + FLOW_SECONDS * 1000,
    };
    const url = new URL(google.authorizationUrl);
    url.search = new URLSearchParams({
      client_id: google.clientId,
      redirect_uri: this.redirectUri(),
      response_type: 'code',
      scope: 'openid email',
      state: state.state,
      nonce: state.nonce,
      code_challenge: createHash('sha256').update(state.verifier).digest('base64url'),
      code_challenge_method: 'S256',
    }).toString();
    return { url: url.href, cookie: this.seal(state) };
  }

  /** The flow of the cookie, if it is ours, current and matches the returned state. */
  resume(cookie: string | undefined, state: string): Flow {
    const [body, mac] = (cookie ?? '').split('.');
    if (!body || !mac || !same(mac, this.mac(body))) throw invalid();
    const parsed = flow.parse(JSON.parse(Buffer.from(body, 'base64url').toString('utf8')));
    if (parsed.expiresAt < Date.now() || !same(parsed.state, state)) throw invalid();
    return parsed;
  }

  /** Trades the code for an identity Google vouches for. */
  async identify(code: string, { verifier, nonce }: Flow): Promise<GoogleIdentity> {
    return this.identityOf(await this.verified(await this.exchange(code, verifier)), nonce);
  }

  /** A number for the app to have Google put in its token. */
  async issueNonce(): Promise<string> {
    this.settings();
    const nonce = random();
    await this.prisma.googleNonce.create({
      data: { hash: hashed(nonce), expiresAt: new Date(Date.now() + FLOW_SECONDS * 1000) },
    });
    return nonce;
  }

  /**
   * The identity in a token of the app, which must carry a number given here that
   * nobody has used: of two requests with it, only one gets through.
   */
  async identifyToken(idToken: string, nonce: string): Promise<GoogleIdentity> {
    const identity = this.identityOf(await this.verified(idToken), nonce);
    const { count } = await this.prisma.googleNonce.deleteMany({
      where: { hash: hashed(nonce), expiresAt: { gt: new Date() } },
    });
    if (count !== 1) throw invalid();
    return identity;
  }

  /** Whether "Sign in with Google" can be used at all, answering 503 if not. */
  assertConfigured(): void {
    this.settings();
  }

  private async exchange(code: string, verifier: string): Promise<string> {
    const google = this.settings();
    try {
      const response = await fetch(google.tokenUrl, {
        method: 'POST',
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          code_verifier: verifier,
          client_id: google.clientId,
          client_secret: google.clientSecret,
          redirect_uri: this.redirectUri(),
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`Token endpoint answered ${response.status}`);
      return z.object({ id_token: z.string() }).parse(await response.json()).id_token;
    } catch (error) {
      throw this.rejected(error);
    }
  }

  /** Signed by Google, for this application and still current. */
  private async verified(idToken: string): Promise<JWTPayload> {
    const google = this.settings();
    try {
      this.jwks ??= createRemoteJWKSet(new URL(google.jwksUrl), { timeoutDuration: TIMEOUT_MS });
      const { payload } = await jwtVerify(idToken, this.jwks, {
        issuer: google.issuers,
        audience: google.clientId,
        algorithms: ['RS256'],
        requiredClaims: ['exp', 'sub', 'nonce'],
      });
      return payload;
    } catch (error) {
      throw this.rejected(error);
    }
  }

  private identityOf(claims: JWTPayload, nonce: string): GoogleIdentity {
    const email = typeof claims.email === 'string' ? claims.email.toLowerCase() : '';
    if (claims.nonce !== nonce || !claims.sub || !email || claims.email_verified !== true) {
      throw invalid();
    }
    // Google only answers for who holds an address today in its own domains. For
    // any other, an old owner could still have a Google account under it.
    const domain = email.slice(email.lastIndexOf('@') + 1);
    const hosted = typeof claims.hd === 'string' && claims.hd.toLowerCase() === domain;
    if (domain !== 'gmail.com' && domain !== 'googlemail.com' && !hosted) throw invalid();
    this.logger.debug({ issuer: claims.iss }, 'Google identity verified');
    return { subject: claims.sub, email };
  }

  private rejected(error: unknown): AppError {
    this.logger.warn({ err: error }, 'Google sign-in failed');
    return invalid();
  }

  private settings() {
    if (!this.config.google) throw new AppError('SERVICE_UNAVAILABLE', 503);
    return this.config.google;
  }

  private redirectUri(): string {
    return `${this.config.apiUrl}/api/v1/auth/google/callback`;
  }

  private seal(state: Flow): string {
    const body = Buffer.from(JSON.stringify(state)).toString('base64url');
    return `${body}.${this.mac(body)}`;
  }

  private mac(body: string): string {
    return createHmac('sha256', this.key).update(body).digest('base64url');
  }
}

function invalid(): AppError {
  return new AppError('INVALID_GOOGLE_TOKEN', 401);
}

function same(a: string, b: string): boolean {
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(a), digest(b));
}
