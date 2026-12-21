import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  addBusinessMemberRequestSchema,
  adminBusinessListQuerySchema,
  adminBusinessPageSchema,
  adminBusinessSchema,
  businessReviewRequestSchema,
  idParamSchema,
  type AddBusinessMemberRequest,
  type AdminBusiness,
  type AdminBusinessListQuery,
  type AdminBusinessPage,
  type BusinessReviewRequest,
} from '@app/contracts';
import { CurrentUser, RequireStaff, type Principal } from '../../platform/http/access.js';
import { requestIdOf } from '../../platform/http/request-id.js';
import { ApiProblemResponse } from '../../platform/openapi/openapi.js';
import { BusinessService } from './business.service.js';

/** Reviewing business accounts. Sales staff and administrators. */
@ApiTags('Staff: businesses')
@ApiProblemResponse()
@RequireStaff('staff_sales')
@Controller('admin/businesses')
export class AdminBusinessController {
  constructor(private readonly businesses: BusinessService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'List applications and businesses',
    description: 'Longest-waiting first.',
  })
  @ApiOkResponse({ description: 'One page.', standardSchema: adminBusinessPageSchema })
  list(
    @Query({ schema: adminBusinessListQuerySchema }) query: AdminBusinessListQuery,
  ): Promise<AdminBusinessPage> {
    return this.businesses.list(query);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'One business with its members' })
  @ApiParam({ name: 'id', description: 'The business.' })
  @ApiOkResponse({ description: 'The business.', standardSchema: adminBusinessSchema })
  get(@Param('id', { schema: idParamSchema }) id: string): Promise<AdminBusiness> {
    return this.businesses.get(id);
  }

  @Post(':id/review')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Approve, reject, suspend or reinstate',
    description:
      'Each decision is possible from one status only; otherwise the answer is 409. The note ' +
      'is shown to the applicant and kept in the audit log.',
  })
  @ApiParam({ name: 'id', description: 'The business.' })
  @ApiOkResponse({ description: 'The business as it now is.', standardSchema: adminBusinessSchema })
  review(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: businessReviewRequestSchema }) body: BusinessReviewRequest,
    @Req() request: Request,
  ): Promise<AdminBusiness> {
    return this.businesses.review(actor, id, body.decision, body.note, requestIdOf(request));
  }

  @Post(':id/members')
  @HttpCode(200)
  @ApiOperation({ summary: 'Add an existing account to the business as a buyer' })
  @ApiParam({ name: 'id', description: 'The business.' })
  @ApiOkResponse({ description: 'The business as it now is.', standardSchema: adminBusinessSchema })
  addMember(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: addBusinessMemberRequestSchema }) body: AddBusinessMemberRequest,
    @Req() request: Request,
  ): Promise<AdminBusiness> {
    return this.businesses.addMember(actor, id, body.email, requestIdOf(request));
  }

  @Delete(':id/members/:userId')
  @HttpCode(200)
  @ApiOperation({ summary: 'Remove a buyer from the business' })
  @ApiParam({ name: 'id', description: 'The business.' })
  @ApiParam({ name: 'userId', description: 'The member.' })
  @ApiOkResponse({ description: 'The business as it now is.', standardSchema: adminBusinessSchema })
  removeMember(
    @CurrentUser() actor: Principal,
    @Param('id', { schema: idParamSchema }) id: string,
    @Param('userId', { schema: idParamSchema }) userId: string,
    @Req() request: Request,
  ): Promise<AdminBusiness> {
    return this.businesses.removeMember(actor, id, userId, requestIdOf(request));
  }
}
