import { Global, Module } from '@nestjs/common';
import type { MiddlewareConsumer, NestModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import { SESSION_PORT } from '../common/ports/session.port.js';
import { AuthErasureStep } from './auth-erasure.step.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { CHALLENGE_SECRETS, DerivedSecrets } from './challenge-secrets.js';
import { ChallengeService } from './challenge.service.js';
import { AUTH_CONFIG, parseAuthConfig } from './config.js';
import { EmailChangeService } from './email-change.service.js';
import { GoogleController } from './google.controller.js';
import { GoogleService } from './google.service.js';
import { KnownDevices } from './known-device.service.js';
import { AdminIdentityGuard, ReauthGuard } from './guards.js';
import { MeView } from './me-view.js';
import { OriginGuard } from './origin.guard.js';
import { SessionService } from './session.service.js';
import { SignInMail } from './sign-in-mail.js';
import { SignInService } from './sign-in.service.js';

/** Accounts without passwords. Global: every module needs to know who is asking. */
@Global()
@Module({
  controllers: [AuthController, GoogleController],
  providers: [
    { provide: AUTH_CONFIG, useFactory: () => parseAuthConfig(process.env) },
    OriginGuard,
    { provide: APP_GUARD, useExisting: OriginGuard },
    DerivedSecrets,
    { provide: CHALLENGE_SECRETS, useExisting: DerivedSecrets },
    KnownDevices,
    SignInMail,
    ChallengeService,
    SessionService,
    { provide: SESSION_PORT, useExisting: SessionService },
    ReauthGuard,
    AdminIdentityGuard,
    MeView,
    SignInService,
    AuthService,
    EmailChangeService,
    GoogleService,
    AuthErasureStep,
  ],
  exports: [
    AUTH_CONFIG,
    SESSION_PORT,
    CHALLENGE_SECRETS,
    SessionService,
    ReauthGuard,
    AdminIdentityGuard,
    MeView,
    EmailChangeService,
    KnownDevices,
  ],
})
export class AuthModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(cookieParser()).forRoutes('{*path}');
  }
}
