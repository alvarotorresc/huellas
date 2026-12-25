import { Global, Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';
import type { DestinationStream } from 'pino';
import { EnvelopeInterceptor } from './common/envelope.interceptor.js';
import { ErrorFilter } from './common/error.filter.js';
import { ENV } from './config/env.js';
import type { Env } from './config/env.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthModule } from './health/health.module.js';
import { loggerParams } from './logging/logger.js';
import { AuthModule } from './auth/auth.module.js';
import { MeModule } from './me/me.module.js';
import { RateLimitModule } from './rate-limit/rate-limit.module.js';
import { CaptchaModule } from './captcha/captcha.module.js';
import { IdempotencyModule } from './idempotency/idempotency.module.js';
import { AuditModule } from './audit/audit.module.js';
import { AdminAuthModule } from './admin-auth/admin-auth.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { MailModule } from './mail/mail.module.js';
import { CryptoModule } from './crypto/crypto.module.js';
import { PhotosModule } from './photos/photos.module.js';
import { GeoModule } from './geo/geo.module.js';
import { AccountModule } from './account/account.module.js';
import { AnimalsModule } from './animals/animals.module.js';
import { LostReportsModule } from './lost-reports/lost-reports.module.js';
import { SightingsModule } from './sightings/sightings.module.js';
import { MatchesModule } from './matches/matches.module.js';
import { MatchingModule } from './matching/matching.module.js';
import { PublicModule } from './public/public.module.js';
import { ClocksModule } from './clocks/clocks.module.js';
import { ZonesModule } from './zones/zones.module.js';
import { PushModule } from './push/push.module.js';
import { SavedReportsModule } from './saved-reports/saved-reports.module.js';
import { DigestModule } from './digest/digest.module.js';
import { SheltersModule } from './shelters/shelters.module.js';
import { ShelterSightingsModule } from './shelter-sightings/shelter-sightings.module.js';
import { TransfersModule } from './transfers/transfers.module.js';
import { AdoptionModule } from './adoption/adoption.module.js';
import { ComplaintsModule } from './complaints/complaints.module.js';
import { SuspensionsModule } from './suspensions/suspensions.module.js';
import { SystemFlagsModule } from './system-flags/system-flags.module.js';
import { MetricsModule } from './metrics/metrics.module.js';
import { RetentionModule } from './retention/retention.module.js';
import { RecadoModule } from './recado/recado.module.js';
import { JobsModule } from './jobs/jobs.module.js';

@Global()
@Module({})
export class AppModule {
  static forRoot(env: Env, logDestination?: DestinationStream): DynamicModule {
    return {
      module: AppModule,
      imports: [
        LoggerModule.forRoot(loggerParams(env, logDestination)),
        DatabaseModule,
        RecadoModule,
        HealthModule,
        AuthModule,
        MeModule,
        RateLimitModule,
        CaptchaModule,
        IdempotencyModule,
        AuditModule,
        AdminAuthModule,
        NotificationsModule,
        MailModule,
        CryptoModule,
        PhotosModule,
        GeoModule,
        AccountModule,
        AnimalsModule,
        LostReportsModule,
        SightingsModule,
        MatchesModule,
        MatchingModule,
        PublicModule,
        ClocksModule,
        ZonesModule,
        PushModule,
        SavedReportsModule,
        DigestModule,
        SheltersModule,
        ShelterSightingsModule,
        TransfersModule,
        AdoptionModule,
        ComplaintsModule,
        SuspensionsModule,
        SystemFlagsModule,
        MetricsModule,
        RetentionModule,
        JobsModule,
      ],
      providers: [
        { provide: ENV, useValue: env },
        { provide: APP_INTERCEPTOR, useClass: EnvelopeInterceptor },
        { provide: APP_FILTER, useClass: ErrorFilter },
      ],
      exports: [ENV],
    };
  }
}
