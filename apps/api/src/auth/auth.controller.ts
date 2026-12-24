import {
  codeRequestedSchema,
  exchangeLinkSchema,
  linkOwnerSchema,
  sessionRefreshSchema,
  signInSchema,
  requestSignInSchema,
  verifyCodeSchema,
  verifyReauthSchema,
  viewLinkSchema,
} from '@huellas/shared';
import type {
  CodeRequested,
  ExchangeLink,
  LinkOwner,
  RequestSignIn,
  SessionRefresh,
  SignIn,
  VerifyCode,
  VerifyReauth,
  ViewLink,
} from '@huellas/shared';
import { Body, Controller, Header, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { CurrentUser, SignedIn } from '../common/session.js';
import { Respond, ZodPipe } from '../common/validation.js';
import { AuthService } from './auth.service.js';
import { SessionService } from './session.service.js';
import type { SessionContext } from './session.service.js';

@Controller('v1/auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
  ) {}

  @Post('code')
  @HttpCode(202)
  @Respond(codeRequestedSchema)
  async code(
    @Req() request: Request,
    @Body(new ZodPipe(requestSignInSchema)) body: RequestSignIn,
  ): Promise<CodeRequested> {
    const { email, captcha } = body;
    return { requestId: await this.auth.requestSignIn(request, 'LOGIN_CODE', email, captcha) };
  }

  @Post('code/verify')
  @HttpCode(200)
  @Respond(signInSchema)
  verify(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Body(new ZodPipe(verifyCodeSchema)) body: VerifyCode,
  ): Promise<SignIn> {
    const { email, code, requestId, ...device } = body;
    return this.auth.verifyCode(request, response, { email, code, requestId }, device);
  }

  @Post('link')
  @HttpCode(202)
  async link(
    @Req() request: Request,
    @Body(new ZodPipe(requestSignInSchema)) body: RequestSignIn,
  ): Promise<object> {
    const { email, captcha } = body;
    await this.auth.requestSignIn(request, 'LOGIN_LINK', email, captcha);
    return {};
  }

  @Post('link/view')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @Respond(linkOwnerSchema)
  viewLink(@Body(new ZodPipe(viewLinkSchema)) { token }: ViewLink): Promise<LinkOwner> {
    return this.auth.viewLink(token);
  }

  @Post('link/exchange')
  @HttpCode(200)
  @Respond(signInSchema)
  exchange(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Body(new ZodPipe(exchangeLinkSchema)) body: ExchangeLink,
  ): Promise<SignIn> {
    const { token, ...device } = body;
    return this.auth.exchangeLink(request, response, token, device);
  }

  @Post('session/refresh')
  @HttpCode(200)
  @SignedIn()
  @Respond(sessionRefreshSchema)
  async refresh(
    @CurrentUser() session: SessionContext,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SessionRefresh> {
    const token = await this.sessions.rotate(session);
    if (!token) return {};
    if (!session.viaCookie) return { token };
    this.sessions.setCookie(response, token);
    return {};
  }

  @Post('logout')
  @HttpCode(204)
  @SignedIn()
  async logout(
    @CurrentUser() session: SessionContext,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.sessions.revoke(session.userId, { id: session.sessionId });
    this.sessions.clearCookie(response);
  }

  @Post('reauth/code')
  @HttpCode(202)
  @SignedIn()
  async reauthCode(
    @Req() request: Request,
    @CurrentUser() session: SessionContext,
  ): Promise<object> {
    await this.auth.requestReauth(request, session);
    return {};
  }

  @Post('reauth/verify')
  @HttpCode(204)
  @SignedIn()
  async reauthVerify(
    @Req() request: Request,
    @CurrentUser() session: SessionContext,
    @Body(new ZodPipe(verifyReauthSchema)) body: VerifyReauth,
  ): Promise<void> {
    await this.auth.verifyReauth(request, session, body.code);
  }
}
