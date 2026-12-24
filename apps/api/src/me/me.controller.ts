import {
  accountSessionSchema,
  changeEmailSchema,
  confirmEmailSchema,
  meSchema,
  updateMeSchema,
} from '@huellas/shared';
import type { AccountSession, ChangeEmail, ConfirmEmail, Me, UpdateMe } from '@huellas/shared';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  EmailChangeService,
  KnownDevices,
  MeView,
  RequireReauth,
  RequireSecondFactorFromAdmin,
  SessionService,
} from '../auth/index.js';
import type { SessionContext } from '../auth/index.js';
import { AppError } from '../common/app-error.js';
import { CurrentUser, SignedIn } from '../common/session.js';
import { Respond, ZodPipe } from '../common/validation.js';
import { PrismaService } from '../database/prisma.service.js';

@Controller('v1/me')
export class MeController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly view: MeView,
    private readonly sessions: SessionService,
    private readonly emails: EmailChangeService,
    private readonly devices: KnownDevices,
  ) {}

  @Get()
  @SignedIn()
  @Respond(meSchema)
  get(@CurrentUser() { userId }: SessionContext): Promise<Me> {
    return this.view.of(userId);
  }

  @Patch()
  @SignedIn()
  @Respond(meSchema)
  async update(
    @CurrentUser() { userId }: SessionContext,
    @Body(new ZodPipe(updateMeSchema)) body: UpdateMe,
  ): Promise<Me> {
    const { quietHours, preferences, ...fields } = body;
    // The row is written only while the account is still there.
    const { count } = await this.prisma.user.updateMany({
      where: { id: userId, status: 'ACTIVE' },
      data: {
        ...fields,
        ...(quietHours !== undefined && {
          quietHoursStartMinute: quietHours?.startMinute ?? null,
          quietHoursEndMinute: quietHours?.endMinute ?? null,
        }),
        reportUpdatesEnabled: preferences?.reportUpdates,
        reportRemindersEnabled: preferences?.reportReminders,
        quietDigestEnabled: preferences?.quietDigest,
      },
    });
    if (count === 0) throw new AppError('UNAUTHORIZED', 401);
    return this.view.of(userId);
  }

  @Post('email')
  @HttpCode(202)
  @RequireReauth()
  @RequireSecondFactorFromAdmin()
  async changeEmail(
    @Req() request: Request,
    @CurrentUser() session: SessionContext,
    @Body(new ZodPipe(changeEmailSchema)) body: ChangeEmail,
  ): Promise<object> {
    await this.emails.request(request, session, body.newEmail);
    return {};
  }

  @Post('email/confirm')
  @HttpCode(200)
  @Respond(meSchema)
  @RequireReauth()
  @RequireSecondFactorFromAdmin()
  async confirmEmail(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @CurrentUser() session: SessionContext,
    @Body(new ZodPipe(confirmEmailSchema)) body: ConfirmEmail,
  ): Promise<Me> {
    const moved = await this.emails.confirm(request, session, body.code);
    // A browser keeps its key under a name that depends on the address.
    if (moved && session.viaCookie) this.devices.setCookie(response, moved.email, moved.token);
    return this.view.of(session.userId);
  }

  @Get('sessions')
  @SignedIn()
  @Respond(z.array(accountSessionSchema))
  async list(@CurrentUser() { userId, sessionId }: SessionContext): Promise<AccountSession[]> {
    const sessions = await this.sessions.list(userId);
    return sessions.map((session) => ({
      id: session.id,
      platform: session.platform,
      deviceLabel: session.deviceLabel,
      originLabel: session.originLabel,
      lastUsedAt: session.lastUsedAt.toISOString(),
      current: session.id === sessionId,
    }));
  }

  /** Closes every other session, and forgets every other device. */
  @Delete('sessions')
  @HttpCode(204)
  @SignedIn()
  async closeOthers(
    @Req() request: Request,
    @CurrentUser() { userId, sessionId }: SessionContext,
  ): Promise<void> {
    await this.sessions.revoke(userId, { except: sessionId });
    const { email } = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (email) await this.devices.forget(email, await this.devices.recognise(request, email));
  }

  @Delete('sessions/:id')
  @HttpCode(204)
  @SignedIn()
  async close(@CurrentUser() { userId }: SessionContext, @Param('id') id: string): Promise<void> {
    const valid = z.uuid().safeParse(id).success;
    // Somebody else's session does not exist for whoever asks.
    if (!valid || (await this.sessions.revoke(userId, { id })) === 0) {
      throw new AppError('NOT_FOUND', 404);
    }
  }
}
