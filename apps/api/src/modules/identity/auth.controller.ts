import { Body, Controller, Delete, Get, Header, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import {
  acceptedResponseSchema,
  csrfResponseSchema,
  doneResponseSchema,
  emailOnlyRequestSchema,
  mfaCodeRequestSchema,
  registerRequestSchema,
  resetPasswordRequestSchema,
  sessionResponseSchema,
  signInRequestSchema,
  verifyEmailRequestSchema,
  type AcceptedResponse,
  type CsrfResponse,
  type DoneResponse,
  type EmailOnlyRequest,
  type MfaCodeRequest,
  type RegisterRequest,
  type ResetPasswordRequest,
  type SessionResponse,
  type SignInRequest,
  type VerifyEmailRequest,
} from '@app/contracts';
import {
  AuthRateLimited,
  CurrentUser,
  OptionalUser,
  Public,
  RequireUser,
  type Principal,
} from '../../platform/http/access.js';
import { requestIdOf } from '../../platform/http/request-id.js';
import { ApiProblemResponse } from '../../platform/openapi/openapi.js';
import { AuthService } from './auth.service.js';
import { CsrfService } from './csrf.service.js';
import { SessionService } from './session.service.js';

const ACCEPTED: AcceptedResponse = { status: 'accepted' };
const DONE: DoneResponse = { status: 'done' };

/**
 * Registration, sign-in and password recovery.
 *
 * Every route that changes something needs the `X-CSRF-Token` header, including the ones
 * that need no sign-in: get a token from `GET /auth/csrf` or `GET /auth/session` first.
 * Routes that take a password, a code or an email address are under the stricter rate limit.
 */
@ApiTags('Sign-in')
@ApiProblemResponse()
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly csrf: CsrfService,
  ) {}

  @Get('csrf')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Get a form token',
    description:
      'Returns the token for the `X-CSRF-Token` header and sets the `csrf` cookie it belongs to.',
  })
  @ApiOkResponse({ description: 'The token.', standardSchema: csrfResponseSchema })
  csrfToken(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @OptionalUser() principal: Principal | undefined,
  ): CsrfResponse {
    const browserId = this.csrf.ensureBrowserId(request, response);
    return { csrfToken: this.csrf.issue(browserId, principal?.sessionId) };
  }

  @Get('session')
  @Public()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Who is signed in',
    description: 'Answers for everyone. Also returns a form token, like `GET /auth/csrf`.',
  })
  @ApiOkResponse({ description: 'The session.', standardSchema: sessionResponseSchema })
  async session(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @OptionalUser() principal: Principal | undefined,
  ): Promise<SessionResponse> {
    const browserId = this.csrf.ensureBrowserId(request, response);
    return this.describe(browserId, principal);
  }

  private async describe(
    browserId: string,
    principal: Pick<Principal, 'userId' | 'sessionId' | 'mfaPending'> | undefined,
  ): Promise<SessionResponse> {
    const csrfToken = this.csrf.issue(browserId, principal?.sessionId);
    if (principal === undefined) {
      return { authenticated: false, mfaPending: false, user: null, csrfToken };
    }
    // Until the code is given, the session says nothing about whose it is.
    if (principal.mfaPending) {
      return { authenticated: true, mfaPending: true, user: null, csrfToken };
    }
    return {
      authenticated: true,
      mfaPending: false,
      user: await this.auth.account(principal.userId),
      csrfToken,
    };
  }

  @Post('register')
  @Public()
  @AuthRateLimited()
  @HttpCode(202)
  @ApiOperation({
    summary: 'Create an account',
    description:
      'Sends a link to confirm the email address. The answer is the same whether or not the ' +
      'address already has an account.',
  })
  @ApiOkResponse({ description: 'Accepted.', standardSchema: acceptedResponseSchema })
  async register(
    @Body({ schema: registerRequestSchema }) body: RegisterRequest,
  ): Promise<AcceptedResponse> {
    await this.auth.register(body);
    return ACCEPTED;
  }

  @Post('verify-email')
  @Public()
  @AuthRateLimited()
  @HttpCode(200)
  @ApiOperation({ summary: 'Confirm an email address with the emailed link' })
  @ApiOkResponse({ description: 'Confirmed.', standardSchema: doneResponseSchema })
  async verifyEmail(
    @Body({ schema: verifyEmailRequestSchema }) body: VerifyEmailRequest,
  ): Promise<DoneResponse> {
    await this.auth.verifyEmail(body.token);
    return DONE;
  }

  @Post('resend-verification')
  @Public()
  @AuthRateLimited()
  @HttpCode(202)
  @ApiOperation({ summary: 'Send the confirmation link again' })
  @ApiOkResponse({ description: 'Accepted.', standardSchema: acceptedResponseSchema })
  async resendVerification(
    @Body({ schema: emailOnlyRequestSchema }) body: EmailOnlyRequest,
  ): Promise<AcceptedResponse> {
    await this.auth.resendVerification(body.email);
    return ACCEPTED;
  }

  @Post('session')
  @Public()
  @AuthRateLimited()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Sign in',
    description:
      'Sets the session cookie. When the account uses two-step sign-in the answer has ' +
      '`mfaPending: true` and the code is sent to `POST /auth/session/mfa`.',
  })
  @ApiOkResponse({ description: 'Signed in.', standardSchema: sessionResponseSchema })
  async signIn(
    @Body({ schema: signInRequestSchema }) body: SignInRequest,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SessionResponse> {
    const result = await this.auth.signIn(body, request, requestIdOf(request));
    this.sessions.writeCookie(response, result);
    const browserId = this.csrf.ensureBrowserId(request, response);
    return this.describe(browserId, result);
  }

  @Post('session/mfa')
  @RequireUser({ allowMfaPending: true })
  @AuthRateLimited()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Finish signing in with the authenticator code' })
  @ApiOkResponse({ description: 'Signed in.', standardSchema: sessionResponseSchema })
  async completeMfa(
    @Body({ schema: mfaCodeRequestSchema }) body: MfaCodeRequest,
    @CurrentUser() principal: Principal,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SessionResponse> {
    const session = await this.auth.completeMfaSignIn(principal, body.code, requestIdOf(request));
    this.sessions.writeCookie(response, session);
    const browserId = this.csrf.ensureBrowserId(request, response);
    return this.describe(browserId, { ...principal, mfaPending: false });
  }

  @Delete('session')
  @Public()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Sign out',
    description: 'Ends the session and removes its cookie. Succeeds when nobody is signed in.',
  })
  @ApiOkResponse({ description: 'Signed out.', standardSchema: doneResponseSchema })
  async signOut(
    @OptionalUser() principal: Principal | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<DoneResponse> {
    if (principal !== undefined) await this.auth.signOut(principal.sessionId);
    this.sessions.removeCookie(response);
    return DONE;
  }

  @Post('password/forgot')
  @Public()
  @AuthRateLimited()
  @HttpCode(202)
  @ApiOperation({
    summary: 'Ask for a link to choose a new password',
    description: 'The answer is the same whether or not the address has an account.',
  })
  @ApiOkResponse({ description: 'Accepted.', standardSchema: acceptedResponseSchema })
  async forgotPassword(
    @Body({ schema: emailOnlyRequestSchema }) body: EmailOnlyRequest,
  ): Promise<AcceptedResponse> {
    await this.auth.requestPasswordReset(body.email);
    return ACCEPTED;
  }

  @Post('password/reset')
  @Public()
  @AuthRateLimited()
  @HttpCode(200)
  @ApiOperation({
    summary: 'Choose a new password with the emailed link',
    description: 'Ends every session of the account. Sign in afterwards with the new password.',
  })
  @ApiOkResponse({ description: 'Password changed.', standardSchema: doneResponseSchema })
  async resetPassword(
    @Body({ schema: resetPasswordRequestSchema }) body: ResetPasswordRequest,
    @Req() request: Request,
  ): Promise<DoneResponse> {
    await this.auth.resetPassword(body, requestIdOf(request));
    return DONE;
  }
}
