import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  doneResponseSchema,
  idParamSchema,
  reasonRequestSchema,
  setRolesRequestSchema,
  staffListQuerySchema,
  staffListResponseSchema,
  staffMemberSchema,
  userLookupQuerySchema,
  type DoneResponse,
  type ReasonRequest,
  type SetRolesRequest,
  type StaffListQuery,
  type StaffListResponse,
  type StaffMember,
  type UserLookupQuery,
} from '@app/contracts';
import { CurrentUser, RequireStaff, type Principal } from '../../platform/http/access.js';
import { requestIdOf } from '../../platform/http/request-id.js';
import { ApiProblemResponse } from '../../platform/openapi/openapi.js';
import { StaffService } from './staff.service.js';

/** Staff accounts and their roles. Administrators only. */
@ApiTags('Staff: roles')
@ApiProblemResponse()
@RequireStaff('admin')
@Controller('admin/users')
export class StaffController {
  constructor(private readonly staff: StaffService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'List everyone who holds a staff role',
    description: 'In order of name, 25 to a page unless asked otherwise.',
  })
  @ApiOkResponse({ description: 'One page of the staff.', standardSchema: staffListResponseSchema })
  list(@Query({ schema: staffListQuerySchema }) query: StaffListQuery): Promise<StaffListResponse> {
    return this.staff.list(query);
  }

  @Get('lookup')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Find one account by its exact email address',
    description: 'To give a first role to someone who is not staff yet.',
  })
  @ApiOkResponse({ description: 'The account.', standardSchema: staffMemberSchema })
  lookup(@Query({ schema: userLookupQuerySchema }) query: UserLookupQuery): Promise<StaffMember> {
    return this.staff.lookup(query.email);
  }

  @Put(':id/roles')
  @ApiOperation({
    summary: 'Set the roles of an account',
    description:
      'Replaces the roles with the list given; an empty list makes the account a customer ' +
      'again. Nobody can change their own roles. The reason is kept in the audit log.',
  })
  @ApiParam({ name: 'id', description: 'The account.' })
  @ApiOkResponse({ description: 'The account as it now is.', standardSchema: staffMemberSchema })
  setRoles(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: setRolesRequestSchema }) body: SetRolesRequest,
    @Req() request: Request,
  ): Promise<StaffMember> {
    return this.staff.setRoles(actor, id, body.roles, body.reason, requestIdOf(request));
  }

  @Post(':id/mfa/reset')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Reset the two-step sign-in of an account',
    description: 'For someone who has lost their authenticator. Signs them out everywhere.',
  })
  @ApiParam({ name: 'id', description: 'The account.' })
  @ApiOkResponse({ description: 'Reset.', standardSchema: doneResponseSchema })
  async resetMfa(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: reasonRequestSchema }) body: ReasonRequest,
    @Req() request: Request,
  ): Promise<DoneResponse> {
    await this.staff.resetMfa(actor, id, body.reason, requestIdOf(request));
    return { status: 'done' };
  }
}
