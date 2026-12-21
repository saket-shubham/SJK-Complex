import { Body, Controller, Get, Header, HttpCode, Patch, Post, Req } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  accountSchema,
  changePasswordRequestSchema,
  doneResponseSchema,
  mfaCodeRequestSchema,
  mfaSetupResponseSchema,
  passwordConfirmationRequestSchema,
  updateProfileRequestSchema,
  type Account,
  type ChangePasswordRequest,
  type DoneResponse,
  type MfaCodeRequest,
  type MfaSetupResponse,
  type PasswordConfirmationRequest,
  type UpdateProfileRequest,
} from '@app/contracts';
import { CurrentUser, RequireUser, type Principal } from '../../platform/http/access.js';
import { requestIdOf } from '../../platform/http/request-id.js';
import { ApiProblemResponse } from '../../platform/openapi/openapi.js';
import { AuthService } from './auth.service.js';

const DONE: DoneResponse = { status: 'done' };

/**
 * The signed-in person's own account. There is no id in these addresses: the account is
 * always the caller's, taken from the session, so one person cannot ask for another's.
 */
@ApiTags('Your account')
@ApiProblemResponse()
@RequireUser()
@Controller('me')
export class AccountController {
  constructor(private readonly auth: AuthService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Your details' })
  @ApiOkResponse({ description: 'The account.', standardSchema: accountSchema })
  me(@CurrentUser() principal: Principal): Promise<Account> {
    return this.auth.account(principal.userId);
  }

  @Patch()
  @ApiOperation({ summary: 'Change your name or phone number' })
  @ApiOkResponse({ description: 'The account as it now is.', standardSchema: accountSchema })
  update(
    @CurrentUser() principal: Principal,
    @Body({ schema: updateProfileRequestSchema }) body: UpdateProfileRequest,
  ): Promise<Account> {
    return this.auth.updateProfile(principal.userId, body);
  }

  @Post('password')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Change your password',
    description: 'Needs the current password. Signs out every other browser.',
  })
  @ApiOkResponse({ description: 'Password changed.', standardSchema: doneResponseSchema })
  async changePassword(
    @CurrentUser() principal: Principal,
    @Body({ schema: changePasswordRequestSchema }) body: ChangePasswordRequest,
    @Req() request: Request,
  ): Promise<DoneResponse> {
    await this.auth.changePassword(principal, body, requestIdOf(request));
    return DONE;
  }

  @Post('mfa/setup')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Start switching on two-step sign-in',
    description:
      'Returns a new authenticator key, once. Nothing is switched on until a code made with ' +
      'it is sent to `POST /me/mfa/confirm`.',
  })
  @ApiOkResponse({ description: 'The key.', standardSchema: mfaSetupResponseSchema })
  startMfa(@CurrentUser() principal: Principal): Promise<MfaSetupResponse> {
    return this.auth.startMfaSetup(principal);
  }

  @Post('mfa/confirm')
  @HttpCode(200)
  @ApiOperation({ summary: 'Switch on two-step sign-in with a first code' })
  @ApiOkResponse({ description: 'Switched on.', standardSchema: doneResponseSchema })
  async confirmMfa(
    @CurrentUser() principal: Principal,
    @Body({ schema: mfaCodeRequestSchema }) body: MfaCodeRequest,
    @Req() request: Request,
  ): Promise<DoneResponse> {
    await this.auth.confirmMfa(principal, body.code, requestIdOf(request));
    return DONE;
  }

  @Post('mfa/disable')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Switch off two-step sign-in',
    description: 'Needs the password. Refused for staff where staff must use two-step sign-in.',
  })
  @ApiOkResponse({ description: 'Switched off.', standardSchema: doneResponseSchema })
  async disableMfa(
    @CurrentUser() principal: Principal,
    @Body({ schema: passwordConfirmationRequestSchema }) body: PasswordConfirmationRequest,
    @Req() request: Request,
  ): Promise<DoneResponse> {
    await this.auth.disableMfa(principal, body.password, requestIdOf(request));
    return DONE;
  }
}
